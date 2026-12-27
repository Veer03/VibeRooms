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
@keyframes vr-fade-up {
  from {
    opacity: 0;
    transform: translateY(6px);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes vr-pop-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.985);
  }
  to {
    opacity: 1;
    transform: none;
  }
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
  padding: 0 13px 0 7px;
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 999px;
  background: rgba(20, 20, 20, 0.94);
  color: #ffffff;
  cursor: pointer;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.55);
  font-size: 13px;
  font-weight: 600;
  line-height: 1;
  animation: vr-fade-up 0.16s ease-out;
}
.vr-launcher:hover {
  background: #2a2a2a;
}
.vr-logo {
  width: 30px;
  height: 30px;
  border-radius: 9px;
  background: #1d2118;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  overflow: hidden;
  box-shadow:
    inset 0 0 0 1px rgba(255, 255, 255, 0.14),
    0 2px 6px rgba(0, 0, 0, 0.4);
}
.vr-logo svg {
  width: 66%;
  height: 66%;
  display: block;
}
.vr-launcher .vr-logo {
  width: 26px;
  height: 26px;
  border-radius: 7px;
}
.vr-launcher-label {
  white-space: nowrap;
}
.vr-chip {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 22px;
  padding: 0 7px 0 5px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
  color: #d6d6d6;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  flex: none;
}
.vr-chip svg {
  width: 13px;
  height: 13px;
  display: block;
  flex: none;
}
.vr-launcher:hover .vr-chip {
  background: rgba(255, 255, 255, 0.13);
  color: #ffffff;
}
.vr-badge {
  min-width: 20px;
  height: 20px;
  padding: 0 5px;
  border-radius: 999px;
  background: #b84a22;
  color: #ffffff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: 700;
  line-height: 1;
}
.vr-peek {
  pointer-events: auto;
  position: absolute;
  right: 16px;
  bottom: 64px;
  width: min(280px, calc(100vw - 32px));
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 9px 11px;
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-left: 3px solid #d87945;
  border-radius: 12px;
  background: rgba(20, 20, 20, 0.96);
  color: #ffffff;
  text-align: left;
  cursor: pointer;
  box-shadow: 0 12px 34px rgba(0, 0, 0, 0.6);
  animation: vr-fade-up 0.18s ease-out;
}
.vr-peek:hover {
  background: #202020;
}
.vr-peek-sender {
  font-size: 11px;
  font-weight: 700;
  line-height: 1.25;
  color: #f0a37f;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.vr-peek-body {
  font-size: 12px;
  line-height: 1.4;
  color: #e6e6e6;
  overflow: hidden;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow-wrap: anywhere;
}
.vr-panel {
  pointer-events: auto;
  position: absolute;
  right: 16px;
  bottom: 16px;
  width: min(340px, calc(100vw - 32px));
  height: min(480px, calc(100vh - 32px));
  max-width: calc(100vw - 32px);
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  background: #141414;
  border: 1px solid #2c2c2c;
  border-radius: 12px;
  box-shadow: 0 20px 60px rgba(0, 0, 0, 0.72);
  overflow: hidden;
  color: #ffffff;
  transform-origin: bottom right;
  animation: vr-pop-in 0.16s ease-out;
}
.vr-resize {
  position: absolute;
  top: 0;
  left: 0;
  width: 24px;
  height: 24px;
  z-index: 3;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: nwse-resize;
  touch-action: none;
  display: block;
}
.vr-resize::before {
  content: "";
  position: absolute;
  top: 6px;
  left: 6px;
  width: 9px;
  height: 9px;
  border-top: 2px solid #666666;
  border-left: 2px solid #666666;
  border-top-left-radius: 3px;
}
.vr-resize:hover::before,
.vr-resize:focus-visible::before {
  border-color: #d0d0d0;
}
.vr-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 10px 10px 32px;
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
  background: #b84a22;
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
.vr-chat {
  position: relative;
  flex: 1;
  min-height: 0;
  display: flex;
}
.vr-messages {
  flex: 1;
  min-width: 0;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 12px 10px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 2px;
  scrollbar-gutter: stable;
  scrollbar-width: thin;
  scrollbar-color: #454545 transparent;
}
.vr-messages::-webkit-scrollbar {
  width: 8px;
}
.vr-messages::-webkit-scrollbar-track {
  background: transparent;
}
.vr-messages::-webkit-scrollbar-thumb {
  background: #3f3f3f;
  border: 2px solid #141414;
  border-radius: 999px;
}
.vr-messages::-webkit-scrollbar-thumb:hover {
  background: #5a5a5a;
}
.vr-messages:focus-visible {
  outline: 2px solid rgba(255, 255, 255, 0.35);
  outline-offset: -2px;
  border-radius: 8px;
}
.vr-empty {
  color: #777777;
  font-size: 12px;
  margin: auto;
  text-align: center;
  padding: 12px 4px;
}
.vr-message {
  display: flex;
  flex-direction: column;
  min-width: 0;
  max-width: 84%;
}
.vr-message--other {
  align-self: flex-start;
  align-items: flex-start;
}
.vr-message--own {
  align-self: flex-end;
  align-items: flex-end;
}
.vr-message--start {
  margin-top: 8px;
}
.vr-message:first-child {
  margin-top: 0;
}
.vr-message-meta {
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  margin: 0 5px 3px;
  color: #b3b3b3;
  overflow-wrap: anywhere;
}
.vr-message-body {
  padding: 6px 10px;
  border-radius: 14px;
  font-size: 13px;
  line-height: 1.42;
  color: #ececec;
  background: #252525;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}
.vr-message--other .vr-message-body {
  border-radius: 14px 14px 14px 5px;
}
.vr-message--other.vr-message--cont .vr-message-body {
  border-top-left-radius: 5px;
}
.vr-message--own .vr-message-body {
  background: #b84a22;
  color: #ffffff;
  border-radius: 14px 14px 5px 14px;
}
.vr-message--own.vr-message--cont .vr-message-body {
  border-top-right-radius: 5px;
}
.vr-message--system {
  align-self: center;
  align-items: center;
  max-width: 92%;
  margin: 6px auto;
}
.vr-sys-pill {
  display: block;
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  color: #9a9a9a;
  font-size: 11px;
  line-height: 1.35;
  text-align: center;
  overflow-wrap: anywhere;
}
.vr-jump {
  pointer-events: auto;
  position: absolute;
  left: 50%;
  bottom: 8px;
  transform: translateX(-50%);
  display: inline-flex;
  align-items: center;
  height: 26px;
  padding: 0 11px;
  border: 1px solid rgba(255, 255, 255, 0.18);
  border-radius: 999px;
  background: rgba(42, 42, 42, 0.96);
  color: #ffffff;
  font-size: 11px;
  font-weight: 600;
  line-height: 1;
  white-space: nowrap;
  cursor: pointer;
  box-shadow: 0 6px 18px rgba(0, 0, 0, 0.55);
  animation: vr-fade-up 0.16s ease-out;
}
.vr-jump:hover {
  background: #383838;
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
  border-color: #d87945;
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
  background: #b84a22;
  border-color: #b84a22;
}
.vr-send:hover:not(:disabled) {
  background: #d05a2b;
  border-color: #d05a2b;
}
@media (prefers-reduced-motion: reduce) {
  .vr-launcher,
  .vr-panel,
  .vr-peek,
  .vr-jump {
    animation: none;
  }
}
`;
