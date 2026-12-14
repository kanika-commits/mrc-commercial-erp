import { NextResponse } from "next/server";

export const PREVIEW_TEST_CONTROLS_FLAG = "SITEQUBE_PREVIEW_TEST_CONTROLS_ENABLED";

export function previewTestControlsEnabled() {
  return process.env[PREVIEW_TEST_CONTROLS_FLAG] === "true";
}

export function requirePreviewTestControls() {
  return previewTestControlsEnabled()
    ? null
    : NextResponse.json({ error: "Clone Preview test controls are disabled in this environment." }, { status: 404 });
}
