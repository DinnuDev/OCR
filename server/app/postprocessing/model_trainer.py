"""
Custom spaCy NER model training pipeline.

This module allows training custom NER models on domain-specific data
collected from user corrections and high-confidence extractions.

Features:
- Train custom spaCy NER models
- Incremental training on existing models
- Model evaluation and validation
- Active learning loop

Usage:
------
    from app.postprocessing.model_trainer import ModelTrainer
    
    trainer = ModelTrainer()
    trainer.prepare_training_data(document_type="invoice")
    metrics = trainer.train_model(epochs=30, dropout=0.3)
    trainer.save_model("custom_invoice_ner")
"""

from __future__ import annotations

import logging
import os
import random
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

try:
    import spacy
    from spacy.training import Example
    from spacy.util import minibatch, compounding
    SPACY_AVAILABLE = True
except ImportError:
    spacy = None
    Example = None
    SPACY_AVAILABLE = False

from ..accuracy import generate_training_data


class ModelTrainer:
    """
    Custom spaCy NER model trainer.
    
    Trains models using data collected from user corrections and
    high-confidence automated extractions.
    """
    
    def __init__(
        self,
        base_model: Optional[str] = None,
        custom_model_dir: Optional[str] = None,
    ):
        """
        Initialize the trainer.
        
        Args:
            base_model: Name of base spaCy model to start from
                        (defaults to first installed candidate from
                        SPACY_MODEL_CANDIDATES or transformer-first list)
            custom_model_dir: Directory to save custom models (default: server/models/)
        """
        if not SPACY_AVAILABLE:
            raise ImportError("spaCy is not installed. Run: pip install spacy")
        
        self.base_model = base_model
        self.nlp: Optional[Any] = None
        self.training_data: List[Tuple[str, Dict]] = []
        self.validation_data: List[Tuple[str, Dict]] = []
        
        if custom_model_dir:
            self.model_dir = Path(custom_model_dir)
        else:
            # Default to server/models/
            from ..config import UPLOAD_DIR
            self.model_dir = Path(UPLOAD_DIR).parent / "models"
        
        self.model_dir.mkdir(exist_ok=True)

    @staticmethod
    def _preferred_models() -> List[str]:
        configured = os.environ.get(
            "SPACY_MODEL_CANDIDATES",
            "en_core_web_trf,en_core_web_lg,en_core_web_md,en_core_web_sm",
        )
        return [m.strip() for m in configured.split(",") if m.strip()]
    
    def prepare_training_data(
        self,
        document_type: Optional[str] = None,
        min_confidence: float = 0.8,
        validation_split: float = 0.2,
    ) -> Dict[str, int]:
        """
        Prepare training data from the accuracy database.
        
        Args:
            document_type: Filter by document type (None = all types)
            min_confidence: Minimum confidence threshold for including examples
            validation_split: Fraction of data to use for validation
        
        Returns:
            Dictionary with counts of training and validation examples
        """
        logger.info(f"Preparing training data (doc_type={document_type}, min_conf={min_confidence})")
        
        # Get training examples from database
        raw_examples = generate_training_data(document_type, min_confidence)
        
        if not raw_examples:
            logger.warning("No training data found in database")
            return {"training": 0, "validation": 0}
        
        # Convert to spaCy format
        spacy_format = []
        for example in raw_examples:
            text = example['text']
            entities = example['entities']
            
            # Convert entities to spaCy format: (start, end, label)
            ent_list = [
                (ent['start'], ent['end'], ent['label'])
                for ent in entities
            ]
            
            spacy_format.append((text, {"entities": ent_list}))
        
        # Shuffle and split into training/validation
        random.shuffle(spacy_format)
        split_idx = int(len(spacy_format) * (1 - validation_split))
        
        self.training_data = spacy_format[:split_idx]
        self.validation_data = spacy_format[split_idx:]
        
        logger.info(f"Prepared {len(self.training_data)} training, {len(self.validation_data)} validation examples")
        
        return {
            "training": len(self.training_data),
            "validation": len(self.validation_data),
        }
    
    def train_model(
        self,
        epochs: int = 30,
        dropout: float = 0.3,
        batch_size: int = 8,
        learn_rate: float = 0.001,
    ) -> Dict[str, Any]:
        """
        Train the custom NER model.
        
        Args:
            epochs: Number of training epochs
            dropout: Dropout rate for regularization
            batch_size: Batch size for training
            learn_rate: Learning rate
        
        Returns:
            Dictionary with training metrics
        """
        if not self.training_data:
            raise ValueError("No training data available. Call prepare_training_data() first.")
        
        logger.info(f"Starting training: {epochs} epochs, dropout={dropout}")
        
        # Load base model or create blank model
        candidates = [self.base_model] if self.base_model else self._preferred_models()
        for candidate in candidates:
            try:
                self.nlp = spacy.load(candidate)
                self.base_model = candidate
                logger.info(f"Loaded base model: {candidate}")
                break
            except OSError:
                continue

        if self.nlp is None:
            attempted = ", ".join(candidates)
            logger.warning(f"No preferred spaCy model found ({attempted}), creating blank model")
            self.nlp = spacy.blank("en")
        
        # Get or create NER component
        if "ner" not in self.nlp.pipe_names:
            ner = self.nlp.add_pipe("ner")
        else:
            ner = self.nlp.get_pipe("ner")
        
        # Add labels from training data
        for text, annotations in self.training_data:
            for ent in annotations.get("entities", []):
                ner.add_label(ent[2])  # Add entity label
        
        # Disable other pipeline components during training
        other_pipes = [pipe for pipe in self.nlp.pipe_names if pipe != "ner"]
        
        # Training loop
        losses_history = []
        
        with self.nlp.disable_pipes(*other_pipes):
            optimizer = self.nlp.begin_training()
            
            for epoch in range(epochs):
                random.shuffle(self.training_data)
                losses = {}
                
                # Create batches with gradually increasing batch size
                batches = minibatch(self.training_data, size=compounding(4.0, batch_size, 1.001))
                
                for batch in batches:
                    examples = []
                    for text, annotations in batch:
                        doc = self.nlp.make_doc(text)
                        example = Example.from_dict(doc, annotations)
                        examples.append(example)
                    
                    self.nlp.update(
                        examples,
                        drop=dropout,
                        sgd=optimizer,
                        losses=losses,
                    )
                
                # Log progress
                loss_value = losses.get("ner", 0.0)
                losses_history.append(loss_value)
                
                if (epoch + 1) % 5 == 0:
                    logger.info(f"Epoch {epoch + 1}/{epochs} - Loss: {loss_value:.4f}")
        
        # Evaluate on validation set
        validation_metrics = self._evaluate_model()
        
        logger.info(f"Training complete. Validation metrics: {validation_metrics}")
        
        return {
            "epochs": epochs,
            "final_loss": losses_history[-1] if losses_history else 0.0,
            "loss_history": losses_history,
            "validation_metrics": validation_metrics,
        }
    
    def _evaluate_model(self) -> Dict[str, float]:
        """
        Evaluate model on validation data.
        
        Returns:
            Dictionary with precision, recall, and f1-score
        """
        if not self.validation_data or not self.nlp:
            return {"precision": 0.0, "recall": 0.0, "f1": 0.0}
        
        true_positives = 0
        false_positives = 0
        false_negatives = 0
        
        for text, annotations in self.validation_data:
            doc = self.nlp(text)
            pred_entities = {(ent.start_char, ent.end_char, ent.label_) for ent in doc.ents}
            
            true_entities = set()
            for start, end, label in annotations.get("entities", []):
                true_entities.add((start, end, label))
            
            # Calculate TP, FP, FN
            true_positives += len(pred_entities & true_entities)
            false_positives += len(pred_entities - true_entities)
            false_negatives += len(true_entities - pred_entities)
        
        # Calculate metrics
        precision = true_positives / (true_positives + false_positives) if (true_positives + false_positives) > 0 else 0.0
        recall = true_positives / (true_positives + false_negatives) if (true_positives + false_negatives) > 0 else 0.0
        f1 = 2 * precision * recall / (precision + recall) if (precision + recall) > 0 else 0.0
        
        return {
            "precision": precision,
            "recall": recall,
            "f1": f1,
        }
    
    def save_model(self, model_name: str) -> Path:
        """
        Save the trained model to disk.
        
        Args:
            model_name: Name for the model directory
        
        Returns:
            Path where model was saved
        """
        if not self.nlp:
            raise ValueError("No model to save. Train a model first.")
        
        output_path = self.model_dir / model_name
        output_path.mkdir(exist_ok=True, parents=True)
        
        self.nlp.to_disk(output_path)
        logger.info(f"Model saved to: {output_path}")
        
        # Save metadata
        metadata = {
            "model_name": model_name,
            "base_model": self.base_model,
            "training_examples": len(self.training_data),
            "validation_examples": len(self.validation_data),
        }
        
        import json
        with open(output_path / "metadata.json", "w") as f:
            json.dump(metadata, f, indent=2)
        
        return output_path
    
    def load_custom_model(self, model_name: str) -> bool:
        """
        Load a previously trained custom model.
        
        Args:
            model_name: Name of the model directory
        
        Returns:
            True if successful, False otherwise
        """
        model_path = self.model_dir / model_name
        
        if not model_path.exists():
            logger.error(f"Model not found: {model_path}")
            return False
        
        try:
            self.nlp = spacy.load(model_path)
            logger.info(f"Loaded custom model: {model_path}")
            return True
        except Exception as e:
            logger.error(f"Failed to load model: {e}")
            return False


def train_model_for_document_type(
    document_type: str,
    epochs: int = 30,
    min_confidence: float = 0.8,
) -> Dict[str, Any]:
    """
    Convenience function to train a model for a specific document type.
    
    Args:
        document_type: Type of document to train for
        epochs: Number of training epochs
        min_confidence: Minimum confidence for training data
    
    Returns:
        Training results dictionary
    """
    trainer = ModelTrainer()
    
    # Prepare data
    data_stats = trainer.prepare_training_data(
        document_type=document_type,
        min_confidence=min_confidence,
    )
    
    if data_stats["training"] == 0:
        return {
            "success": False,
            "message": "No training data available",
            "data_stats": data_stats,
        }
    
    # Train model
    metrics = trainer.train_model(epochs=epochs)
    
    # Save model
    model_name = f"custom_{document_type}_ner"
    model_path = trainer.save_model(model_name)
    
    return {
        "success": True,
        "message": f"Model trained successfully",
        "data_stats": data_stats,
        "training_metrics": metrics,
        "model_path": str(model_path),
        "model_name": model_name,
    }


def evaluate_custom_model(model_name: str, test_data: List[Tuple[str, Dict]]) -> Dict[str, float]:
    """
    Evaluate a custom model on test data.
    
    Args:
        model_name: Name of the custom model
        test_data: List of (text, annotations) tuples
    
    Returns:
        Dictionary with evaluation metrics
    """
    trainer = ModelTrainer()
    
    if not trainer.load_custom_model(model_name):
        return {"error": "Failed to load model"}
    
    trainer.validation_data = test_data
    return trainer._evaluate_model()
