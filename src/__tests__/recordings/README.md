Sessions recorded on a device, one JSON file each (`KeyboardAvoidingRecording`).

1. Open a QA screen in the example app and press "Record" in the bar.
2. Reproduce the behaviour, then press "Share" and send the JSON to your computer.
3. Save it here as `<platform>-<screen>-<what-happened>.json`.

`recording.test.ts` replays every file through the current reducer and checks
the invariants on each step.
