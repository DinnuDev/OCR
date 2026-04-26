import { createSlice } from "@reduxjs/toolkit";

const uploadSlice = createSlice({
  name: "upload",
  initialState: { queue: [] },
  reducers: {
    addFile(state, { payload }) {
      state.queue.push(payload);
    },

    updateFile(state, { payload }) {
      const { uid, ...changes } = payload;
      const item = state.queue.find((f) => f.uid === uid);
      if (item) Object.assign(item, changes);
    },

    removeFile(state, { payload: uid }) {
      state.queue = state.queue.filter((f) => f.uid !== uid);
    },

    markInterrupted(state) {
      state.queue.forEach((f) => {
        if (f.status === "uploading") f.status = "interrupted";
      });
    },

    clearFinished(state) {
      state.queue = state.queue.filter(
        (f) => f.status !== "done" && f.status !== "error"
      );
    },
  },
});

export const { addFile, updateFile, removeFile, markInterrupted, clearFinished } =
  uploadSlice.actions;

export default uploadSlice.reducer;
