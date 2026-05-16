import { createSlice } from "@reduxjs/toolkit";

const assistantSlice = createSlice({
  name: "assistant",
  initialState: {
    isOpen: false,
    isPanelMinimised: false,
  },
  reducers: {
    openAssistant(state) {
      state.isOpen = true;
      state.isPanelMinimised = false;
    },
    closeAssistant(state) {
      state.isOpen = false;
    },
    toggleAssistant(state) {
      state.isOpen = !state.isOpen;
      if (state.isOpen) state.isPanelMinimised = false;
    },
    minimisePanel(state) {
      state.isPanelMinimised = true;
    },
    restorePanel(state) {
      state.isPanelMinimised = false;
    },
  },
});

export const {
  openAssistant,
  closeAssistant,
  toggleAssistant,
  minimisePanel,
  restorePanel,
} = assistantSlice.actions;

export default assistantSlice.reducer;
