import type { KeyboardAvoidingStep } from '../keyboard-avoiding-recording'

/*
 * Invariants every reducer step must keep, whatever the events before it.
 * Shared by the property-based tests (random events) and the recording tests
 * (events captured on a device).
 */

export const LAYOUT_EPSILON = 1

export function expectStepInvariants({
	before,
	event,
	state,
	effects,
}: KeyboardAvoidingStep): void {
	// The spacer height is never negative.
	expect(state.spacer.height).toBeGreaterThanOrEqual(0)

	// A closed keyboard leaves no pending scroll and no spacer.
	if (event.type === 'keyboard' && event.height <= 0) {
		expect(state.phase.type).toBe('stable')
		expect(state.spacer.height).toBe(0)
	}

	// An upward scroll never goes past the measured scroll range.
	const scrollY = 'scrollY' in event ? event.scrollY : 0
	const range = Math.max(
		0,
		state.layout.contentHeight - state.layout.viewportHeight,
	)
	for (const effect of effects) {
		if (effect.type === 'scrollTo' && effect.y > scrollY) {
			expect(effect.y).toBeLessThanOrEqual(range + LAYOUT_EPSILON)
		}
	}

	// A resume from an earlier focus wait never ends the current one.
	if (
		event.type === 'resume' &&
		event.waitReason === 'focusRemeasure' &&
		before.phase.type === 'awaitingFocusMeasurement' &&
		event.requestId !== before.phase.requestId
	) {
		expect(state.phase).toEqual(before.phase)
	}
}
