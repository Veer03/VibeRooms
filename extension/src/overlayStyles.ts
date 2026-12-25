export const OVERLAY_STYLES = `
:host {
  all: initial;
}
.vr-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  font-family: "Netflix Sans", "Helvetica Neue", Helvetica, Arial, sans-serif;
  font-size: 13px;
  line-height: 1.4;
  color: #ffffff;
  text-align: left;
  -webkit-font-smoothing: antialiased;
}
.vr-layer *,
.vr-layer *::before,
.vr-layer *::after {
  box-sizing: border-box;
}
.vr-layer [hidden] {
  display: none !important;
}
.vr-layer button,
.vr-layer input {
  font-family: inherit;
}
.vr-layer button:focus-visible,
.vr-layer input:focus-visible {
  outline: 2px solid #ffffff;
  outline-offset: 2px;
}
.vr-launcher {
  pointer-events: auto;
  position: absolute;
  right: 16px;
  bottom: 16px;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 40px;
  padding: 0 14px 0 7px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  background: rgba(20, 20, 20, 0.94);
  color: #ffffff;
  cursor: pointer;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
}
.vr-launcher:hover {
  background: #2a2a2a;
}
.vr-logo {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  background: #e50914;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: Georgia, "Times New Roman", serif;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: -0.5px;
  flex: none;
}
.vr-badge {
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: #e50914;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}
.vr-panel {
  pointer-events: auto;
  position: absolute;
  right: 16px;
  bottom: 16px;
  width: min(340px, calc(100vw - 24px));
  height: min(480px, calc(100vh - 32px));
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  background: #141414;
  border: 1px solid #2c2c2c;
  border-radius: 12px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.72);
  overflow: hidden;
  color: #ffffff;
}
.vr-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 10px 10px 12px;
  background: linear-gradient(180deg, #1d1d1d, #141414);
  border-bottom: 1px solid #262626;
  flex: none;
}
.vr-header-text {
  min-width: 0;
  flex: 1;
}
.vr-title {
  margin: 0;
  font-size: 14px;
  font-weight: 700;
  line-height: 1.2;
  letter-spacing: 0.01em;
  color: #ffffff;
}
.vr-sub {
  margin: 2px 0 0;
  display: flex;
  align-items: center;
  gap: 6px;
  color: #b3b3b3;
  font-size: 11px;
  line-height: 1.3;
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.vr-sub-text {
  overflow: hidden;
  text-overflow: ellipsis;
}
.vr-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: #777777;
  flex: none;
}
.vr-dot[data-status="connected"] {
  background: #46d369;
}
.vr-dot[data-status="connecting"] {
  background: #f5c518;
}
.vr-dot[data-status="disconnected"] {
  background: #e50914;
}
.vr-icon-btn {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  border: 0;
  background: transparent;
  color: #ffffff;
  cursor: pointer;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  line-height: 1;
  flex: none;
}
.vr-icon-btn:hover {
  background: #2a2a2a;
}
.vr-pairing {
  padding: 20px 16px;
  color: #b3b3b3;
  display: flex;
  flex-direction: column;
  gap: 10px;
  overflow-y: auto;
}
.vr-pairing-title {
  margin: 0;
  color: #ffffff;
  font-size: 16px;
  font-weight: 700;
  line-height: 1.25;
}
.vr-pairing p {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
}
.vr-pairing-status {
  color: #f5c518;
  font-size: 12px;
  line-height: 1.4;
  margin: 0;
}
.vr-pairing-status.is-error {
  color: #ff6b6b;
}
.vr-paired {
  display: flex;
  flex-direction: column;
  min-height: 0;
  flex: 1;
}
.vr-sync-line {
  padding: 6px 12px;
  color: #b3b3b3;
  font-size: 11px;
  line-height: 1.35;
  border-bottom: 1px solid #222222;
  display: flex;
  align-items: center;
  gap: 6px;
  flex: none;
}
.vr-sync-line .vr-dot {
  width: 6px;
  height: 6px;
  background: #e50914;
}
.vr-messages {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
  scrollbar-width: thin;
  scrollbar-color: #3a3a3a transparent;
}
.vr-empty {
  color: #777777;
  font-size: 12px;
  margin: auto 0;
  text-align: center;
  padding: 12px 4px;
}
.vr-message {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}
.vr-message-meta {
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  color: #b3b3b3;
  overflow-wrap: anywhere;
}
.vr-message--own .vr-message-meta {
  color: #ffffff;
}
.vr-message-body {
  font-size: 13px;
  line-height: 1.4;
  color: #e5e5e5;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.vr-message--system {
  color: #8a8a8a;
  font-size: 11px;
  font-style: italic;
  line-height: 1.35;
  padding: 1px 0;
  overflow-wrap: anywhere;
}
.vr-toast {
  margin: 8px 12px 0;
  padding: 7px 9px;
  border-radius: 8px;
  background: #2a2a2a;
  color: #ffffff;
  font-size: 12px;
  line-height: 1.35;
  flex: none;
}
.vr-toast.is-error {
  background: rgba(229, 9, 20, 0.16);
  border: 1px solid rgba(229, 9, 20, 0.35);
  color: #ffb3b3;
}
.vr-sync-hint {
  margin: 8px 12px 0;
  padding: 7px 9px;
  border-radius: 8px;
  background: rgba(245, 197, 24, 0.12);
  border: 1px solid rgba(245, 197, 24, 0.3);
  color: #f5c518;
  font-size: 12px;
  line-height: 1.35;
  flex: none;
}
.vr-emoji-picker {
  flex: none;
  border-top: 1px solid #262626;
  background: #181818;
  padding: 8px 10px;
  max-height: 190px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: #3a3a3a transparent;
}
.vr-emoji-label {
  margin: 0 0 5px;
  font-size: 10px;
  font-weight: 600;
  color: #b3b3b3;
  text-transform: uppercase;
  letter-spacing: 0.08em;
}
.vr-emoji-recent {
  margin-bottom: 8px;
}
.vr-emoji-tabs {
  display: flex;
  gap: 3px;
  flex-wrap: wrap;
  margin-bottom: 6px;
}
.vr-emoji-tab {
  border: 0;
  background: transparent;
  color: #b3b3b3;
  font-size: 11px;
  font-weight: 500;
  line-height: 1;
  padding: 6px 7px;
  border-radius: 6px;
  cursor: pointer;
}
.vr-emoji-tab:hover {
  background: #262626;
  color: #ffffff;
}
.vr-emoji-tab[aria-selected="true"] {
  background: #333333;
  color: #ffffff;
}
.vr-emoji-grid {
  display: flex;
  flex-wrap: wrap;
  gap: 2px;
}
.vr-emoji-btn {
  border: 0;
  background: transparent;
  cursor: pointer;
  font-size: 18px;
  line-height: 1;
  padding: 4px;
  border-radius: 6px;
  font-family: "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif;
}
.vr-emoji-btn:hover {
  background: #2a2a2a;
}
.vr-form {
  flex: none;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 10px;
  border-top: 1px solid #262626;
  background: #181818;
}
.vr-input {
  flex: 1;
  min-width: 0;
  height: 34px;
  border-radius: 8px;
  border: 1px solid #333333;
  background: #101010;
  color: #ffffff;
  padding: 0 10px;
  font-size: 13px;
  line-height: 1;
  outline: none;
}
.vr-input::placeholder {
  color: #777777;
  opacity: 1;
}
.vr-input:focus {
  border-color: #e50914;
  outline: none;
}
.vr-input:disabled,
.vr-send:disabled,
.vr-emoji-trigger:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.vr-emoji-trigger,
.vr-send {
  height: 34px;
  border-radius: 8px;
  border: 1px solid #333333;
  background: #222222;
  color: #ffffff;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
  line-height: 1;
  padding: 0 10px;
  flex: none;
}
.vr-emoji-trigger:hover:not(:disabled) {
  background: #2d2d2d;
}
.vr-send {
  background: #e50914;
  border-color: #e50914;
}
.vr-send:hover:not(:disabled) {
  background: #f6121d;
  border-color: #f6121d;
}
`;
