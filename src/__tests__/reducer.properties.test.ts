import fc from 'fast-check'
import {
	createInitialKeyboardAvoidingState,
	reduceKeyboardAvoidingScroll,
	type FocusedField,
	type KeyboardAvoidingEffect,
	type KeyboardAvoidingEvent,
	type KeyboardAvoidingState,
} from '../keyboard-avoiding-scroll-reducer'

/*
 * Property-based tests: random event sequences, folded through the reducer,
 * must never break these invariants. The events are not required to be
 * consistent with each other (a real device would not send some of these
 * orders), which makes the invariants stronger, not weaker.
 */

const ENV = { bottomOffset: 16, windowHeight: 800 }
const LAYOUT_EPSILON = 1

const fieldArb: fc.Arbitrary<FocusedField> = fc.record({
	target: fc.integer({ min: 1, max: 4 }),
	absoluteY: fc.integer({ min: 0, max: 780 }),
	height: fc.integer({ min: 40, max: 300 }),
})
const focusedArb = fc.option(fieldArb, { nil: null })
const scrollYArb = fc.integer({ min: 0, max: 800 })
const keyboardHeightArb = fc.oneof(
	fc.constant(0),
	fc.constant(300),
	fc.constant(340),
	fc.integer({ min: 0, max: 400 }),
)

const eventArb: fc.Arbitrary<KeyboardAvoidingEvent> = fc.oneof(
	fc.record({
		type: fc.constant('keyboard' as const),
		height: keyboardHeightArb,
		progress: fc.double({ min: 0, max: 1, noNaN: true }),
		scrollY: scrollYArb,
		focused: focusedArb,
	}),
	fc.record({
		type: fc.constant('keyboardWillMove' as const),
		targetHeight: keyboardHeightArb,
		scrollY: scrollYArb,
		focused: focusedArb,
	}),
	fc.record({
		type: fc.constant('focus' as const),
		focused: focusedArb,
		scrollY: scrollYArb,
	}),
	fc.record({
		type: fc.constant('viewport' as const),
		height: fc.integer({ min: 400, max: 800 }),
	}),
	fc.record({
		type: fc.constant('childrenLaidOut' as const),
		height: fc.integer({ min: 400, max: 1600 }),
	}),
	fc.record({
		type: fc.constant('spacerLaidOut' as const),
		height: fc.integer({ min: 0, max: 800 }),
	}),
	fc.record({
		type: fc.constant('contentSized' as const),
		height: fc.integer({ min: 400, max: 2400 }),
	}),
	fc.record({
		type: fc.constant('resume' as const),
		waitReason: fc.constantFrom(
			'focusRemeasure' as const,
			'layoutChanged' as const,
			'contentSized' as const,
		),
		requestId: fc.integer({ min: 0, max: 5 }),
		scrollY: scrollYArb,
		focused: focusedArb,
	}),
)

type Step = {
	before: KeyboardAvoidingState
	event: KeyboardAvoidingEvent
	after: KeyboardAvoidingState
	effects: KeyboardAvoidingEffect[]
}

/**
 * One generated input. A `bottomOffsetChanged` event comes with the new
 * offset, which every later event is reduced with as well.
 */
type Input = { event: KeyboardAvoidingEvent; bottomOffset?: number }

const inputArb: fc.Arbitrary<Input> = fc.oneof(
	{ arbitrary: eventArb.map(event => ({ event })), weight: 9 },
	{
		arbitrary: fc.record({
			event: fc.record({
				type: fc.constant('bottomOffsetChanged' as const),
				scrollY: scrollYArb,
			}),
			bottomOffset: fc.integer({ min: 0, max: 200 }),
		}),
		weight: 1,
	},
)

function runAll(inputs: Input[]): Step[] {
	let state = createInitialKeyboardAvoidingState()
	let env = ENV
	return inputs.map(({ event, bottomOffset }) => {
		if (bottomOffset !== undefined) {
			env = { ...env, bottomOffset }
		}
		const step = reduceKeyboardAvoidingScroll(state, event, env)
		const result = { before: state, event, after: step.state, effects: step.effects }
		state = step.state
		return result
	})
}

const eventsArb = fc.array(inputArb, { maxLength: 60 })
const RUNS = { numRuns: 2000 }

describe('reducer invariants over random event sequences', () => {
	test('the spacer height is never negative', () => {
		fc.assert(
			fc.property(eventsArb, events => {
				for (const { after } of runAll(events)) {
					expect(after.spacer.height).toBeGreaterThanOrEqual(0)
				}
			}),
			RUNS,
		)
	})

	test('a closed keyboard leaves no pending scroll and no spacer', () => {
		fc.assert(
			fc.property(eventsArb, events => {
				for (const { event, after } of runAll(events)) {
					if (event.type === 'keyboard' && event.height <= 0) {
						expect(after.phase.type).toBe('stable')
						expect(after.spacer.height).toBe(0)
					}
				}
			}),
			RUNS,
		)
	})

	test('an upward scroll never goes past the measured scroll range', () => {
		fc.assert(
			fc.property(eventsArb, events => {
				for (const { event, after, effects } of runAll(events)) {
					const scrollY = 'scrollY' in event ? event.scrollY : 0
					const range = Math.max(
						0,
						after.layout.contentHeight - after.layout.viewportHeight,
					)
					for (const effect of effects) {
						if (effect.type === 'scrollTo' && effect.y > scrollY) {
							expect(effect.y).toBeLessThanOrEqual(range + LAYOUT_EPSILON)
						}
					}
				}
			}),
			RUNS,
		)
	})

	test('a resume from an earlier focus wait never ends the current one', () => {
		fc.assert(
			fc.property(eventsArb, events => {
				for (const { before, event, after } of runAll(events)) {
					if (
						event.type === 'resume' &&
						event.waitReason === 'focusRemeasure' &&
						before.phase.type === 'awaitingFocusMeasurement' &&
						event.requestId !== before.phase.requestId
					) {
						expect(after.phase).toEqual(before.phase)
					}
				}
			}),
			RUNS,
		)
	})
})

describe('two focus changes before the first measurement returns', () => {
	const FIELD_A = { target: 1, absoluteY: 300, height: 40 }
	const FIELD_B = { target: 2, absoluteY: 700, height: 40 }

	test("A's late resume does not end the wait for B", () => {
		let state = createInitialKeyboardAvoidingState()
		const send = (event: KeyboardAvoidingEvent) => {
			const step = reduceKeyboardAvoidingScroll(state, event, ENV)
			state = step.state
			return step.effects
		}
		const focusWaitId = (effects: KeyboardAvoidingEffect[]) => {
			const wait = effects.find(
				effect => effect.type === 'wait' && effect.reason === 'focusRemeasure',
			)
			return wait?.type === 'wait' ? wait.requestId : undefined
		}

		send({ type: 'viewport', height: 800 })
		send({ type: 'childrenLaidOut', height: 1400 })
		send({ type: 'contentSized', height: 1400 })
		send({ type: 'focus', focused: { ...FIELD_A, target: 9 }, scrollY: 0 })
		send({ type: 'keyboard', height: 300, progress: 1, scrollY: 0, focused: FIELD_A })

		const waitA = focusWaitId(send({ type: 'focus', focused: FIELD_A, scrollY: 0 }))
		const waitB = focusWaitId(send({ type: 'focus', focused: FIELD_B, scrollY: 0 }))
		expect(waitA).not.toEqual(waitB)

		// A's measurement comes back after B was focused.
		const late = send({
			type: 'resume',
			waitReason: 'focusRemeasure',
			requestId: waitA,
			scrollY: 0,
			focused: FIELD_B,
		})
		expect(late).toEqual([])
		expect(state.phase.type).toBe('awaitingFocusMeasurement')

		// B's own measurement ends the wait and scrolls to B.
		const own = send({
			type: 'resume',
			waitReason: 'focusRemeasure',
			requestId: waitB,
			scrollY: 0,
			focused: FIELD_B,
		})
		expect(own).toEqual([{ type: 'scrollTo', y: 256, shouldAnimate: true }])
		expect(state.phase.type).toBe('stable')
	})
})
