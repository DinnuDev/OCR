from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from ..database import (
    db_get_execution,
    db_get_rule,
    db_get_rules,
    db_get_workflow,
    db_insert_execution,
    db_update_execution,
)
from ..rules import compile_rules, evaluate_rules

logger = logging.getLogger(__name__)

MAX_STEPS = 200


def execute_workflow(workflow_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    wf = db_get_workflow(workflow_id)
    if not wf:
        raise ValueError(f"Workflow {workflow_id!r} not found")
    if not wf["is_active"]:
        raise ValueError(f"Workflow {workflow_id!r} is inactive")

    ex_id = db_insert_execution(workflow_id, data)
    db_update_execution(ex_id, status="running")

    try:
        result = _run(wf, data, ex_id)
    except Exception as exc:
        logger.exception("Workflow execution %s failed", ex_id)
        db_update_execution(ex_id, status="failed", error=str(exc))
        raise

    return result


def resume_execution(execution_id: str, data: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    ex = db_get_execution(execution_id)
    if not ex:
        raise ValueError(f"Execution {execution_id!r} not found")
    if ex["status"] != "pending":
        raise ValueError(f"Execution {execution_id!r} is not in pending state (status={ex['status']})")

    wf = db_get_workflow(ex["workflow_id"])
    if not wf:
        raise ValueError("Parent workflow not found")

    merged = {**ex["input_data"], **(data or {})}
    db_update_execution(execution_id, status="running", input_data=merged)

    try:
        result = _run(wf, merged, execution_id, resume_from=ex["current_node"], existing_trace=ex["execution_trace"])
    except Exception as exc:
        logger.exception("Workflow resume %s failed", execution_id)
        db_update_execution(execution_id, status="failed", error=str(exc))
        raise

    return result


def _run(
    wf: dict,
    data: Dict[str, Any],
    ex_id: str,
    resume_from: Optional[str] = None,
    existing_trace: Optional[List[dict]] = None,
) -> Dict[str, Any]:
    definition = wf["definition"]
    nodes: List[dict] = definition.get("nodes", [])
    edges: List[dict] = definition.get("edges", [])
    start_node: str = definition.get("start_node", "")

    node_map: Dict[str, dict] = {n["id"]: n for n in nodes}
    edge_map: Dict[str, List[dict]] = {}
    for e in edges:
        edge_map.setdefault(e["from"], []).append(e)

    if not start_node or start_node not in node_map:
        raise ValueError("Workflow definition missing valid start_node")

    trace: List[dict] = list(existing_trace or [])
    visited: set = set()
    current_id = resume_from or start_node
    steps = 0

    while current_id is not None:
        if steps >= MAX_STEPS:
            raise RuntimeError(f"Max steps ({MAX_STEPS}) exceeded — possible cycle")
        if current_id in visited:
            raise RuntimeError(f"Cycle detected at node {current_id!r}")
        visited.add(current_id)
        steps += 1

        node = node_map.get(current_id)
        if not node:
            raise ValueError(f"Node {current_id!r} not found in definition")

        db_update_execution(ex_id, current_node=current_id)

        node_result, extra = _execute_node(node, data, wf["document_type"])

        trace_entry: dict = {
            "node":   current_id,
            "type":   node.get("type"),
            "result": node_result,
        }
        if extra:
            trace_entry.update(extra)
        trace.append(trace_entry)
        db_update_execution(ex_id, execution_trace=trace)

        if node.get("type") == "end":
            final = node.get("result", node_result)
            db_update_execution(ex_id, status="completed", final_result=str(final), current_node=current_id)
            return {
                "execution_id": ex_id,
                "workflow_id":  wf["id"],
                "final_result": final,
                "trace":        trace,
            }

        if node.get("type") == "human":
            db_update_execution(ex_id, status="pending", current_node=current_id)
            return {
                "execution_id": ex_id,
                "workflow_id":  wf["id"],
                "status":       "pending",
                "pending_node": current_id,
                "trace":        trace,
            }

        outgoing = edge_map.get(current_id, [])
        next_id = _resolve_next(outgoing, node_result)
        if next_id is None and outgoing:
            default_edges = [e for e in outgoing if not e.get("condition")]
            next_id = default_edges[0]["to"] if default_edges else None
        if next_id is None:
            raise ValueError(f"No matching transition from node {current_id!r} for result {node_result!r}")

        current_id = next_id

    db_update_execution(ex_id, status="completed")
    return {"execution_id": ex_id, "workflow_id": wf["id"], "trace": trace}


def _execute_node(node: dict, data: Dict[str, Any], document_type: str):
    node_type = node.get("type")
    extra: dict = {}

    if node_type == "rule":
        rule_id = node.get("rule_id")
        if not rule_id:
            raise ValueError(f"Rule node {node['id']} missing rule_id")
        raw_rule = db_get_rule(rule_id)
        if not raw_rule:
            raise ValueError(f"Rule {rule_id!r} not found")
        compiled = compile_rules([raw_rule])
        if not compiled:
            raise ValueError(f"Rule {rule_id!r} failed to compile")
        eval_result = evaluate_rules(document_type, data, compiled, mode="FIRST_MATCH")
        matched = [r for r in eval_result.get("matched_rules", []) if r.get("matched")]
        decision = matched[0]["actions"].get("decision", "no_match") if matched else "no_match"
        extra["matched_rules"] = [r["rule_id"] for r in matched]
        return decision, extra

    if node_type == "decision":
        condition = node.get("condition")
        if not condition:
            raise ValueError(f"Decision node {node['id']} missing condition")
        from ..rules.engine import _compile_condition, _eval_condition
        compiled_cond = _compile_condition(condition)
        trace_buf: list = []
        result = _eval_condition(compiled_cond, data, trace_buf)
        extra["condition_trace"] = trace_buf
        return result, extra

    if node_type == "action":
        action_cfg = node.get("action", {})
        action_type = action_cfg.get("type", "log")
        
        if action_type == "normalize":
            from ..postprocessing.normalizer import normalize_text
            raw_text = data.get("ocr_text", "")
            normalized = normalize_text(raw_text)
            data["normalized_text"] = normalized
            extra["text_length"] = len(normalized)
            return "done", extra
        
        elif action_type == "classify_all":
            from ..database import db_get_all_schemas
            
            text = data.get("normalized_text", data.get("ocr_text", ""))
            lower_text = text.lower()
            
            # Get all schemas and score each one
            all_schemas = db_get_all_schemas()
            scores: Dict[str, int] = {}
            
            for doc_type, schema in all_schemas.items():
                hints = schema.get("classifier_hints", [])
                score = sum(1 for kw in hints if kw.lower() in lower_text)
                if score > 0:
                    scores[doc_type] = score
            
            # Sort by score descending
            identified = sorted(scores.keys(), key=lambda k: scores[k], reverse=True)
            
            data["identified_types"] = identified
            data["classification_scores"] = scores
            extra["total_types_found"] = len(identified)
            extra["top_types"] = identified[:5] if identified else []
            
            return "done", extra
        
        elif action_type == "extract_multi_schema":
            from ..postprocessing.extractor import extract_fields_with_candidates
            from ..postprocessing.cleaner import clean_data
            from ..database import db_get_all_schemas
            
            text = data.get("normalized_text", data.get("ocr_text", ""))
            identified_types = data.get("identified_types", [])
            all_schemas = db_get_all_schemas()
            
            extractions: Dict[str, dict] = {}
            
            for doc_type in identified_types:
                schema = all_schemas.get(doc_type)
                if not schema:
                    continue
                
                try:
                    raw_fields, candidates = extract_fields_with_candidates(text, schema)
                    cleaned = clean_data(raw_fields, schema)
                    
                    extractions[doc_type] = {
                        "extracted_fields": cleaned,
                        "candidates": candidates,
                        "confidence": data.get("classification_scores", {}).get(doc_type, 0)
                    }
                except Exception as e:
                    logger.warning(f"Extraction failed for {doc_type}: {e}")
                    extractions[doc_type] = {
                        "extracted_fields": {},
                        "candidates": {},
                        "error": str(e)
                    }
            
            data["extractions"] = extractions
            extra["schemas_extracted"] = len(extractions)
            return "done", extra
        
        elif action_type == "validate_all":
            from ..postprocessing.validator import Validator
            from ..database import db_get_all_schemas
            
            extractions = data.get("extractions", {})
            all_schemas = db_get_all_schemas()
            validator = Validator()
            
            validation_results: Dict[str, dict] = {}
            
            for doc_type, extraction in extractions.items():
                schema = all_schemas.get(doc_type)
                if not schema:
                    continue
                
                extracted_fields = extraction.get("extracted_fields", {})
                valid, errors = validator.validate(extracted_fields, schema)
                
                validation_results[doc_type] = {
                    "valid": valid,
                    "errors": errors,
                    "field_count": len(extracted_fields),
                    "required_fields_met": len([f for f, spec in schema.get("fields", {}).items() 
                                                  if spec.get("required") and extracted_fields.get(f) is not None])
                }
            
            data["validation_results"] = validation_results
            extra["validated_schemas"] = len(validation_results)
            extra["all_valid"] = all(v.get("valid", False) for v in validation_results.values())
            return "done", extra
        
        elif action_type == "format_json":
            extractions = data.get("extractions", {})
            validation_results = data.get("validation_results", {})
            identified_types = data.get("identified_types", [])
            
            output = {
                "document_summary": {
                    "total_document_types_identified": len(identified_types),
                    "document_types": identified_types,
                    "classification_scores": data.get("classification_scores", {})
                },
                "extracted_data": []
            }
            
            for doc_type in identified_types:
                extraction = extractions.get(doc_type, {})
                validation = validation_results.get(doc_type, {})
                
                doc_entry = {
                    "document_type": doc_type,
                    "confidence_score": extraction.get("confidence", 0),
                    "validation": {
                        "is_valid": validation.get("valid", False),
                        "errors": validation.get("errors", []),
                        "field_count": validation.get("field_count", 0),
                        "required_fields_met": validation.get("required_fields_met", 0)
                    },
                    "extracted_fields": extraction.get("extracted_fields", {}),
                    "field_candidates": extraction.get("candidates", {})
                }
                
                if "error" in extraction:
                    doc_entry["extraction_error"] = extraction["error"]
                
                output["extracted_data"].append(doc_entry)
            
            data["final_output"] = output
            extra["output_size"] = len(str(output))
            return "done", extra
        
        elif action_type == "set_field":
            field = action_cfg.get("field")
            value = action_cfg.get("value")
            if field:
                data[field] = value
                extra["set_field"] = {field: value}
        
        elif action_type == "log":
            logger.info("Workflow action log: node=%s data_keys=%s", node["id"], list(data.keys()))
        
        return "done", extra

    if node_type == "end":
        return node.get("result", "end"), extra

    if node_type == "human":
        return "pending", extra

    if node_type == "doc_type_eval":
        doc_type = node.get("document_type")
        if not doc_type:
            raise ValueError(f"doc_type_eval node {node['id']} missing document_type")
        active_rules = db_get_rules(document_type=doc_type, active_only=True)
        extra["document_type"] = doc_type
        extra["rules_evaluated"] = len(active_rules)
        if not active_rules:
            extra["matched_rules"] = []
            extra["rule_decisions"] = {}
            return "no_match", extra

        compiled = compile_rules(active_rules)
        eval_result = evaluate_rules(doc_type, data, compiled, mode="ALL_MATCH")
        matched = [r for r in eval_result.get("matched_rules", []) if r.get("matched")]

        DECISION_RANK = {"reject": 4, "manual_review": 3, "flag": 2, "approve": 1, "no_match": 0}
        worst_decision = "no_match"
        worst_rank = 0
        rule_decisions: dict = {}
        for r in matched:
            d = r.get("actions", {}).get("decision", "no_match")
            rule_name = r.get("rule_name") or r["rule_id"]
            rule_decisions[rule_name] = d
            if DECISION_RANK.get(d, 0) > worst_rank:
                worst_rank = DECISION_RANK[d]
                worst_decision = d

        extra["matched_rules"] = [r.get("rule_name") or r["rule_id"] for r in matched]
        extra["rule_decisions"] = rule_decisions
        return worst_decision, extra

    if node_type == "branch":
        field    = node.get("field", "")
        operator = node.get("operator", "equals")
        value    = node.get("value", "")
        actual   = data.get(field)
        try:
            if operator == "equals":
                result = str(actual) == str(value)
            elif operator == "not_equals":
                result = str(actual) != str(value)
            elif operator == "contains":
                result = str(value).lower() in str(actual or "").lower()
            elif operator == "gt":
                result = float(actual or 0) > float(value)
            elif operator == "gte":
                result = float(actual or 0) >= float(value)
            elif operator == "lt":
                result = float(actual or 0) < float(value)
            elif operator == "lte":
                result = float(actual or 0) <= float(value)
            else:
                result = False
        except (ValueError, TypeError):
            result = False
        extra["field"]         = field
        extra["actual_value"]  = actual
        extra["condition_met"] = result
        return "true" if result else "false", extra

    raise ValueError(f"Unknown node type: {node_type!r}")


def _resolve_next(outgoing: List[dict], result: Any) -> Optional[str]:
    result_str = str(result).lower()
    for edge in outgoing:
        cond = edge.get("condition")
        if cond is None:
            continue
        if str(cond).lower() == result_str:
            return edge["to"]
        if isinstance(result, bool):
            if cond is True and result is True:
                return edge["to"]
            if cond is False and result is False:
                return edge["to"]
    return None
