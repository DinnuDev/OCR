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

    /**
     * Called on app startup: any entry stuck in "uploading" had its XHR
     * interrupted (browser closed / refresh during the network transfer).
     * These cannot be resumed, so mark them as interrupted.
     */
    markInterrupted(state) {
      state.queue.forEach((f) => {
        if (f.status === "uploading") f.status = "interrupted";
      });
    },
  },
});

export const { addFile, updateFile, removeFile, markInterrupted } =
  uploadSlice.actions;

export default uploadSlice.reducer;
