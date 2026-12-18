import assert from "node:assert/strict";
import { test } from "node:test";

import { visibleOutputs } from "../deck.ts";

/**
 * The shape of mpv 0.37 `audio-device-list` on a PipeWire machine, with two sound cards.
 */
const pipewireMachine = [
  { name: "auto", description: "Autoselect device" },
  { name: "pipewire", description: "Default (pipewire)" },
  { name: "pipewire/alsa_output.pci-0000_00_1b.0.analog-stereo", description: "Built-in Audio" },
  { name: "pipewire/alsa_output.usb-Focusrite-00.analog-stereo", description: "Scarlett 2i2" },
  { name: "pulse/alsa_output.pci-0000_00_1b.0.analog-stereo", description: "Built-in Audio" },
  { name: "pulse/alsa_output.usb-Focusrite-00.analog-stereo", description: "Scarlett 2i2" },
  { name: "alsa", description: "Default (alsa)" },
  { name: "alsa/lavrate", description: "Rate Converter Plugin Using Libav/FFmpeg Library" },
  { name: "jack", description: "Default (jack)" },
];

test("each PipeWire device shows once, with no ALSA plugins", () => {
  assert.deepEqual(
    visibleOutputs(pipewireMachine).map((output) => output.description),
    ["Autoselect device", "Default (pipewire)", "Built-in Audio", "Scarlett 2i2", "Default (jack)"],
  );
});

test("PulseAudio devices show when there is no PipeWire copy", () => {
  const pulseOnly = pipewireMachine.filter((device) => !device.name.startsWith("pipewire"));

  assert.deepEqual(
    visibleOutputs(pulseOnly).map((output) => output.id),
    [
      "auto",
      "pulse/alsa_output.pci-0000_00_1b.0.analog-stereo",
      "pulse/alsa_output.usb-Focusrite-00.analog-stereo",
      "jack",
    ],
  );
});

test("ALSA devices show when there is no sound server", () => {
  const alsaOnly = [
    { name: "auto", description: "Autoselect device" },
    { name: "alsa/hw:CARD=PCH,DEV=0", description: "Built-in Audio" },
  ];

  assert.deepEqual(
    visibleOutputs(alsaOnly).map((output) => output.id),
    ["auto", "alsa/hw:CARD=PCH,DEV=0"],
  );
});
