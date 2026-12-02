/// <reference types="node" />
import fs from 'fs'
import path from 'path'
import {
	createInitialKeyboardAvoidingState,
	reduceKeyboardAvoidingScroll,
	type KeyboardAvoidingEnv,
	type KeyboardAvoidingEvent,
} from '../keyboard-avoiding-scroll-reducer'
import {
	createKeyboardAvoidingRecording,
	replayKeyboardAvoidingRecording,
	type KeyboardAvoidingRecording,
	type KeyboardAvoidingStep,
} from '../keyboard-avoiding-recording'
import { expectStepInvariants } from './invariants'

const ENV: KeyboardAvoidingEnv = { bottomOffset: 16, windowHeight: 800 }
const FIELD = { target: 1, absoluteY: 700, height: 40 }

/** A short session: layout, focus, keyboard opening, keyboard closing. */
const SESSION: KeyboardAvoidingEvent[] = [
	{ type: 'viewport', height: 800 },
	{ type: 'childrenLaidOut', height: 1400 },
	{ type: 'contentSized', height: 1400 },
	{ type: 'focus', focused: FIELD, scrollY: 0 },
	{ type: 'keyboardWillMove', targetHeight: 300, scrollY: 0, focused: FIELD },
	{ type: 'keyboard', height: 150, progress: 0.5, scrollY: 0, focused: FIELD },
	{ type: 'keyboard', height: 300, progress: 1, scrollY: 0, focused: FIELD },
	{ type: 'keyboardWillMove', targetHeight: 0, scrollY: 256, focused: FIELD },
	{ type: 'keyboard', height: 0, progress: 0, scrollY: 256, focused: FIELD },
]

/** What onReducerStep would have reported for these events. */
function reportedSteps(events: KeyboardAvoidingEvent[]): KeyboardAvoidingStep[] {
	let state = createInitialKeyboardAvoidingState()
	return events.map(event => {
		const before = state
		const result = reduceKeyboardAvoidingScroll(before, event, ENV)
		state = result.state
		return { before, event, env: ENV, state: result.state, effects: result.effects }
	})
}

describe('recordings', () => {
	test('a recording survives JSON and replays to the reported steps', () => {
		const steps = reportedSteps(SESSION)
		const recording = createKeyboardAvoidingRecording(steps)
		const parsed: KeyboardAvoidingRecording = JSON.parse(
			JSON.stringify(recording),
		)

		expect(replayKeyboardAvoidingRecording(parsed)).toEqual(steps)
	})

	test('a recording started mid-session replays from its first state', () => {
		const tail = reportedSteps(SESSION).slice(4)
		const recording = createKeyboardAvoidingRecording(tail)

		expect(recording).not.toBeNull()
		expect(replayKeyboardAvoidingRecording(recording!)).toEqual(tail)
	})

	test('no steps make no recording', () => {
		expect(createKeyboardAvoidingRecording([])).toBeNull()
	})
})

/*
 * Sessions recorded on devices with the example app's "Record" and "Share"
 * buttons. Each file in ./recordings is replayed through the current reducer,
 * every replayed step must keep the invariants, and the replay must run the
 * same effects the device ran. A recording of a bug
 * stays here as its regression test; add a test of its own below when the
 * bug needs a check the invariants do not cover.
 */
const RECORDINGS_DIR = path.join(__dirname, 'recordings')
const recordingFiles = fs
	.readdirSync(RECORDINGS_DIR)
	.filter(name => name.endsWith('.json'))

describe('recorded device sessions', () => {
	if (recordingFiles.length === 0) {
		test.todo('record a session on a device and add it to ./recordings')
		return
	}

	test.each(recordingFiles)('%s keeps the invariants', name => {
		const recording: KeyboardAvoidingRecording = JSON.parse(
			fs.readFileSync(path.join(RECORDINGS_DIR, name), 'utf8'),
		)
		expect(recording.version).toBe(1)

		replayKeyboardAvoidingRecording(recording).forEach(expectStepInvariants)
	})

	// The reducer is a pure function, so the current one reproduces what the
	// device did. When a change is meant to alter this, record the session
	// again and replace the file.
	test.each(recordingFiles)('%s replays to the effects the device ran', name => {
		const recording: KeyboardAvoidingRecording = JSON.parse(
			fs.readFileSync(path.join(RECORDINGS_DIR, name), 'utf8'),
		)

		const replayed = replayKeyboardAvoidingRecording(recording)
		expect(replayed.map(step => step.effects)).toEqual(
			recording.steps.map(step => step.effects),
		)
	})
})
