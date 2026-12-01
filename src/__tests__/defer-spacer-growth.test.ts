import {
	createInitialKeyboardAvoidingState,
	reduceKeyboardAvoidingScroll,
	type KeyboardAvoidingEvent,
	type KeyboardAvoidingState,
} from '../keyboard-avoiding-scroll-reducer'

const ENV = { bottomOffset: 16, windowHeight: 800 }
const FIELD = { target: 1, absoluteY: 700, height: 40 }
const GROWN_FIELD = { target: 1, absoluteY: 700, height: 120 }

function step(state: KeyboardAvoidingState, event: KeyboardAvoidingEvent) {
	return reduceKeyboardAvoidingScroll(state, event, ENV)
}

test('a focus resize keeps the spacer until the content height arrives', () => {
	let state = createInitialKeyboardAvoidingState()
	state = step(state, { type: 'viewport', height: 800 }).state
	state = step(state, { type: 'contentSized', height: 800 }).state
	state = step(state, { type: 'focus', focused: FIELD, scrollY: 0 }).state

	const opening = step(state, {
		type: 'keyboardWillMove',
		targetHeight: 300,
		scrollY: 0,
		focused: FIELD,
	})
	expect(opening.state.spacer.height).toBeGreaterThan(0)
	state = opening.state
	state = step(state, {
		type: 'spacerLaidOut',
		height: state.spacer.height,
	}).state
	state = step(state, {
		type: 'contentSized',
		height: 800 + state.spacer.laidOutHeight,
	}).state

	const keyboardFrame = step(state, {
		type: 'keyboard',
		height: 300,
		progress: 1,
		scrollY: 0,
		focused: FIELD,
	})
	expect(keyboardFrame.effects.some(effect => effect.type === 'scrollTo')).toBe(
		true,
	)
	state = keyboardFrame.state

	const spacerBeforeResize = state.spacer.height
	const resized = step(state, {
		type: 'focus',
		focused: GROWN_FIELD,
		scrollY: 0,
	})
	expect(resized.state.spacer.height).toBe(spacerBeforeResize)
	expect(resized.effects.some(effect => effect.type === 'scrollTo')).toBe(
		false,
	)
	state = resized.state

	state = step(state, {
		type: 'contentSized',
		height:
			800 + (GROWN_FIELD.height - FIELD.height) + state.spacer.laidOutHeight,
	}).state
	const resumed = step(state, {
		type: 'resume',
		waitReason: 'contentSized',
		scrollY: 0,
		focused: GROWN_FIELD,
	})
	expect(resumed.effects.some(effect => effect.type === 'scrollTo')).toBe(true)
})
