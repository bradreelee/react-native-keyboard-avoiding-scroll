import {
	createInitialKeyboardAvoidingState,
	reduceKeyboardAvoidingScroll,
	type KeyboardAvoidingEffect,
	type KeyboardAvoidingEnv,
	type KeyboardAvoidingEvent,
	type KeyboardAvoidingState,
} from '../keyboard-avoiding-scroll-reducer'

/*
 * Worked geometry shared by every test:
 * - window 800, bottomOffset 16, keyboard 300
 *   -> keyboard top 500, an input must end at or above y 484
 * - FIELD_HIGH ends at 340: already clear, no scroll
 * - FIELD_LOW ends at 740: 256 past the line, so the target scroll is 256
 * - viewport 800 and content 800: nothing to scroll, so a 256 spacer is needed
 * - the children wrapper is 800, so the content is 800 + the spacer once the
 *   content height has caught up
 */
const ENV = { bottomOffset: 16, windowHeight: 800 }
const KEYBOARD = 300
const FIELD_HIGH = { target: 1, absoluteY: 300, height: 40 }
const FIELD_LOW = { target: 2, absoluteY: 700, height: 40 }
const NEEDED_SCROLL = 256
const BASE_CONTENT = 800

type Run = {
	/** Tests that change `bottomOffset` replace it; every later event uses it. */
	env: KeyboardAvoidingEnv
	state: KeyboardAvoidingState
	effects: KeyboardAvoidingEffect[]
	send: (event: KeyboardAvoidingEvent) => KeyboardAvoidingEffect[]
}

function run(): Run {
	const r: Run = {
		env: ENV,
		state: createInitialKeyboardAvoidingState(),
		effects: [],
		send(event) {
			const step = reduceKeyboardAvoidingScroll(r.state, event, r.env)
			r.state = step.state
			r.effects = step.effects
			return step.effects
		},
	}
	r.send({ type: 'viewport', height: 800 })
	r.send({ type: 'childrenLaidOut', height: BASE_CONTENT })
	r.send({ type: 'contentSized', height: BASE_CONTENT })
	return r
}

const scrolls = (effects: KeyboardAvoidingEffect[]) =>
	effects.filter(effect => effect.type === 'scrollTo')
const waits = (effects: KeyboardAvoidingEffect[]) =>
	effects.flatMap(effect => (effect.type === 'wait' ? [effect.reason] : []))

/** Opens the keyboard over FIELD_LOW the usual way and scrolls it clear. */
function openOverLowField(): Run {
	const r = run()
	r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
	r.send({
		type: 'keyboardWillMove',
		targetHeight: KEYBOARD,
		scrollY: 0,
		focused: FIELD_LOW,
	})
	r.send({ type: 'spacerLaidOut', height: NEEDED_SCROLL })
	r.send({ type: 'contentSized', height: BASE_CONTENT + NEEDED_SCROLL })
	const opened = r.send({
		type: 'keyboard',
		height: KEYBOARD,
		progress: 1,
		scrollY: 0,
		focused: FIELD_LOW,
	})
	expect(scrolls(opened)).toEqual([
		{ type: 'scrollTo', y: NEEDED_SCROLL, shouldAnimate: true },
	])
	return r
}

describe('a keyboard that grows after it fully opened', () => {
	test('animates a real growth and snaps a 1px jitter', () => {
		const r = run()
		// Long content: the range already covers every target, no spacer needed.
		r.send({ type: 'childrenLaidOut', height: 1400 })
		r.send({ type: 'contentSized', height: 1400 })
		r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
		const keyboard = (height: number) =>
			r.send({
				type: 'keyboard',
				height,
				progress: 1,
				scrollY: NEEDED_SCROLL,
				focused: FIELD_LOW,
			})
		r.send({
			type: 'keyboard',
			height: KEYBOARD,
			progress: 1,
			scrollY: 0,
			focused: FIELD_LOW,
		})

		// 301: line at 483, input ends at 740 -> 257. Jitter, so no animation.
		expect(keyboard(301)).toEqual([
			{ type: 'scrollTo', y: 257, shouldAnimate: false },
		])
		// 340 (a suggestion bar): line at 444 -> 296. Animated.
		expect(keyboard(340)).toEqual([
			{ type: 'scrollTo', y: 296, shouldAnimate: true },
		])
		// Shrinking while still open does nothing.
		expect(keyboard(320)).toEqual([])
	})
})

describe('a closing keyboard (Android frames)', () => {
	test('brings the view down with the keyboard instead of jumping at the end', () => {
		const r = openOverLowField()
		r.send({
			type: 'keyboardWillMove',
			targetHeight: 0,
			scrollY: NEEDED_SCROLL,
			focused: FIELD_LOW,
		})

		// Keyboard 150: line at 800 - 150 - 16 = 634, input ends at 740.
		const halfway = r.send({
			type: 'keyboard',
			height: 150,
			progress: 0.5,
			scrollY: NEEDED_SCROLL,
			focused: FIELD_LOW,
		})
		expect(halfway).toEqual([
			{ type: 'scrollTo', y: 106, shouldAnimate: false },
		])

		const closed = r.send({
			type: 'keyboard',
			height: 0,
			progress: 0,
			scrollY: 106,
			focused: FIELD_LOW,
		})
		expect(closed).toEqual([])
		expect(r.state.spacer.height).toBe(0)
	})

	test('leaves alone a view the user already scrolled below the follow line', () => {
		const r = openOverLowField()
		r.send({
			type: 'keyboardWillMove',
			targetHeight: 0,
			scrollY: 50,
			focused: FIELD_LOW,
		})
		const halfway = r.send({
			type: 'keyboard',
			height: 150,
			progress: 0.5,
			scrollY: 50,
			focused: FIELD_LOW,
		})
		expect(halfway).toEqual([])
	})
})

describe('a closing keyboard over a field near the window bottom', () => {
	test('lands on the range as the keyboard closes instead of jumping after it', () => {
		// The field ends at 790, 10 above the window bottom and so inside
		// bottomOffset (16) even with no keyboard: the follow line at height 0
		// is scroll 6, but without the spacer the range is 0.
		const FIELD_EDGE = { target: 3, absoluteY: 750, height: 40 }
		const r = run()
		r.send({ type: 'focus', focused: FIELD_EDGE, scrollY: 0 })
		r.send({
			type: 'keyboardWillMove',
			targetHeight: KEYBOARD,
			scrollY: 0,
			focused: FIELD_EDGE,
		})
		// 790 - (800 - 300 - 16) = 306
		r.send({ type: 'spacerLaidOut', height: 306 })
		r.send({ type: 'contentSized', height: BASE_CONTENT + 306 })
		r.send({
			type: 'keyboard',
			height: KEYBOARD,
			progress: 1,
			scrollY: 0,
			focused: FIELD_EDGE,
		})
		r.send({
			type: 'keyboardWillMove',
			targetHeight: 0,
			scrollY: 306,
			focused: FIELD_EDGE,
		})

		// Halfway: the follow line is 156, minus half of the excess 6.
		expect(
			r.send({
				type: 'keyboard',
				height: 150,
				progress: 0.5,
				scrollY: 306,
				focused: FIELD_EDGE,
			}),
		).toEqual([{ type: 'scrollTo', y: 153, shouldAnimate: false }])

		// Almost closed: the follow line is 9, nearly all of the excess is gone.
		const last = r.send({
			type: 'keyboard',
			height: 3,
			progress: 0.01,
			scrollY: 153,
			focused: FIELD_EDGE,
		})
		const y = (last[0] as { y: number }).y
		expect(y).toBeCloseTo(3.06, 2)
	})
})

describe('a scroll the content cannot reach yet', () => {
	/** Keyboard opens with no keyboardWillMove, so no spacer is ready. */
	function openWithoutSpacer(): Run {
		const r = run()
		r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
		const opened = r.send({
			type: 'keyboard',
			height: KEYBOARD,
			progress: 1,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		// The wait schedules nothing: the layout reports will resume it.
		expect(opened).toEqual([])
		expect(r.state.phase.type).toBe('awaitingScrollRange')
		expect(r.state.spacer.height).toBe(NEEDED_SCROLL)
		return r
	}

	const resume = (r: Run, waitReason: 'layoutChanged' | 'contentSized') =>
		r.send({ type: 'resume', waitReason, scrollY: 0, focused: FIELD_LOW })

	test('every layout report during the wait asks for a check', () => {
		const r = openWithoutSpacer()
		expect(waits(r.send({ type: 'spacerLaidOut', height: 100 }))).toEqual([
			'layoutChanged',
		])
		expect(
			waits(r.send({ type: 'contentSized', height: BASE_CONTENT + 100 })),
		).toEqual(['contentSized'])
		expect(
			waits(r.send({ type: 'childrenLaidOut', height: BASE_CONTENT })),
		).toEqual(['layoutChanged'])
		expect(waits(r.send({ type: 'viewport', height: 800 }))).toEqual([
			'layoutChanged',
		])
	})

	test('a partial layout keeps waiting without scheduling anything', () => {
		const r = openWithoutSpacer()
		r.send({ type: 'spacerLaidOut', height: 100 })
		r.send({ type: 'contentSized', height: BASE_CONTENT + 100 })
		expect(resume(r, 'contentSized')).toEqual([])
		expect(r.state.phase.type).toBe('awaitingScrollRange')
	})

	test('scrolls once, on the first resume that finds the range ready', () => {
		const r = openWithoutSpacer()
		r.send({ type: 'spacerLaidOut', height: NEEDED_SCROLL })
		r.send({ type: 'contentSized', height: BASE_CONTENT + NEEDED_SCROLL })

		expect(resume(r, 'contentSized')).toEqual([
			{ type: 'scrollTo', y: NEEDED_SCROLL, shouldAnimate: true },
		])
		// The resume still queued from the spacer report finds nothing to do.
		expect(resume(r, 'layoutChanged')).toEqual([])
	})

	test('does not scroll while the content height is from before the spacer', () => {
		const r = openWithoutSpacer()
		// The spacer laid out, but the content height still says 800. Scrolling
		// now would be clamped, and growing the spacer from this range would
		// count the shortfall twice.
		r.send({ type: 'spacerLaidOut', height: NEEDED_SCROLL })
		expect(resume(r, 'layoutChanged')).toEqual([])
		expect(r.state.spacer.height).toBe(NEEDED_SCROLL)

		r.send({ type: 'contentSized', height: BASE_CONTENT + NEEDED_SCROLL })
		expect(resume(r, 'contentSized')).toEqual([
			{ type: 'scrollTo', y: NEEDED_SCROLL, shouldAnimate: true },
		])
	})

	test('scrolls when the content height does not change at all', () => {
		const r = openWithoutSpacer()
		// The children shrink by exactly the spacer height, so the content
		// stays 800 and no contentSized will come. The numbers still agree.
		r.send({ type: 'childrenLaidOut', height: BASE_CONTENT - NEEDED_SCROLL })
		r.send({ type: 'spacerLaidOut', height: NEEDED_SCROLL })
		const step = resume(r, 'layoutChanged')
		// The range is 800 - 800 = 0 again, so the spacer grows once more.
		expect(scrolls(step)).toEqual([])
		expect(r.state.spacer.height).toBe(NEEDED_SCROLL * 2)
	})

	test('a keyboard that closes during the wait ends it', () => {
		const r = openWithoutSpacer()
		r.send({
			type: 'keyboard',
			height: 0,
			progress: 0,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		expect(r.state.phase.type).toBe('stable')
		expect(r.state.spacer.height).toBe(0)

		// Layout that arrives after the close neither waits nor scrolls.
		expect(r.send({ type: 'spacerLaidOut', height: NEEDED_SCROLL })).toEqual(
			[],
		)
		expect(resume(r, 'layoutChanged')).toEqual([])
	})

	test('trusts the content height before the children wrapper has laid out', () => {
		const r: Run = {
			env: ENV,
			state: createInitialKeyboardAvoidingState(),
			effects: [],
			send(event) {
				const step = reduceKeyboardAvoidingScroll(r.state, event, r.env)
				r.state = step.state
				r.effects = step.effects
				return step.effects
			},
		}
		r.send({ type: 'viewport', height: 800 })
		r.send({ type: 'contentSized', height: BASE_CONTENT + NEEDED_SCROLL })
		r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
		const opened = r.send({
			type: 'keyboard',
			height: KEYBOARD,
			progress: 1,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		expect(scrolls(opened)).toEqual([
			{ type: 'scrollTo', y: NEEDED_SCROLL, shouldAnimate: true },
		])
	})
})

describe('layout events in the other order', () => {
	test('scrolls even when contentSized came before the spacer laid out', () => {
		const r = run()
		r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
		r.send({
			type: 'keyboardWillMove',
			targetHeight: KEYBOARD,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		// The content height already includes the spacer, so no second
		// contentSized will follow the spacer's layout.
		r.send({ type: 'contentSized', height: BASE_CONTENT + NEEDED_SCROLL })

		// The keyboard opens before the spacer reports: 1056 is not 800 + 0
		// yet, so the content cannot be trusted and the scroll waits.
		const opened = r.send({
			type: 'keyboard',
			height: KEYBOARD,
			progress: 1,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		expect(opened).toEqual([])

		expect(waits(r.send({ type: 'spacerLaidOut', height: NEEDED_SCROLL }))).toEqual(
			['layoutChanged'],
		)
		const checked = r.send({
			type: 'resume',
			waitReason: 'layoutChanged',
			scrollY: 0,
			focused: FIELD_LOW,
		})
		expect(checked).toEqual([
			{ type: 'scrollTo', y: NEEDED_SCROLL, shouldAnimate: true },
		])
	})
})

describe('moving focus to another input while the keyboard is open', () => {
	test('waits for the new input to be measured, then scrolls to it with animation', () => {
		const r = run()
		r.send({ type: 'focus', focused: FIELD_HIGH, scrollY: 0 })
		r.send({
			type: 'keyboard',
			height: KEYBOARD,
			progress: 1,
			scrollY: 0,
			focused: FIELD_HIGH,
		})
		expect(scrolls(r.effects)).toEqual([])

		// The "next" button moves focus to the low input.
		const moved = r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
		expect(scrolls(moved)).toEqual([])
		expect(waits(moved)).toEqual(['focusRemeasure'])
		expect(r.state.spacer.height).toBe(NEEDED_SCROLL)

		// Layout settles, but only the fresh measurement may end the wait.
		r.send({ type: 'spacerLaidOut', height: NEEDED_SCROLL })
		r.send({ type: 'contentSized', height: BASE_CONTENT + NEEDED_SCROLL })
		const layoutResume = r.send({
			type: 'resume',
			waitReason: 'layoutChanged',
			scrollY: 0,
			focused: FIELD_LOW,
		})
		expect(scrolls(layoutResume)).toEqual([])

		const focusWait = moved.find(effect => effect.type === 'wait')
		const measured = r.send({
			type: 'resume',
			waitReason: 'focusRemeasure',
			requestId: focusWait?.type === 'wait' ? focusWait.requestId : undefined,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		expect(scrolls(measured)).toEqual([
			{ type: 'scrollTo', y: NEEDED_SCROLL, shouldAnimate: true },
		])
	})
})

describe('bottomOffset changing while the keyboard is open', () => {
	// A 60pt CTA measured after the input was avoided: the input must now end
	// at 500 - 76 = 424, so the target is 740 - 424 = 316.
	const RAISED_OFFSET = ENV.bottomOffset + 60
	const RAISED_SCROLL = NEEDED_SCROLL + 60

	test('a larger offset grows the spacer, then scrolls up animated', () => {
		const r = openOverLowField()
		r.env = { ...ENV, bottomOffset: RAISED_OFFSET }

		expect(
			r.send({ type: 'bottomOffsetChanged', scrollY: NEEDED_SCROLL }),
		).toEqual([])
		expect(r.state.spacer.height).toBe(RAISED_SCROLL)

		r.send({ type: 'spacerLaidOut', height: RAISED_SCROLL })
		const sized = r.send({
			type: 'contentSized',
			height: BASE_CONTENT + RAISED_SCROLL,
		})
		expect(waits(sized)).toEqual(['contentSized'])

		const resumed = r.send({
			type: 'resume',
			waitReason: 'contentSized',
			scrollY: NEEDED_SCROLL,
			focused: { ...FIELD_LOW, absoluteY: FIELD_LOW.absoluteY - NEEDED_SCROLL },
		})
		expect(scrolls(resumed)).toEqual([
			{ type: 'scrollTo', y: RAISED_SCROLL, shouldAnimate: true },
		])
		expect(r.state.phase).toEqual({ type: 'stable' })
	})

	test('scrolls at once when the range already covers the new target', () => {
		const r = openOverLowField()
		r.send({ type: 'childrenLaidOut', height: BASE_CONTENT + 1000 })
		r.send({
			type: 'contentSized',
			height: BASE_CONTENT + 1000 + NEEDED_SCROLL,
		})
		r.env = { ...ENV, bottomOffset: RAISED_OFFSET }

		expect(
			scrolls(r.send({ type: 'bottomOffsetChanged', scrollY: NEEDED_SCROLL })),
		).toEqual([{ type: 'scrollTo', y: RAISED_SCROLL, shouldAnimate: true }])
	})

	test('a smaller offset leaves the view where it is', () => {
		const r = openOverLowField()
		r.env = { ...ENV, bottomOffset: 0 }

		expect(
			r.send({ type: 'bottomOffsetChanged', scrollY: NEEDED_SCROLL }),
		).toEqual([])
		expect(r.state.spacer.height).toBe(NEEDED_SCROLL)
	})

	test('does nothing while the keyboard is closed', () => {
		const r = run()
		r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
		r.env = { ...ENV, bottomOffset: RAISED_OFFSET }

		expect(r.send({ type: 'bottomOffsetChanged', scrollY: 0 })).toEqual([])
		expect(r.state.spacer.height).toBe(0)
	})

	test('leaves an opening keyboard to its next frame, which uses the new offset', () => {
		const r = run()
		r.send({ type: 'childrenLaidOut', height: BASE_CONTENT + 1000 })
		r.send({ type: 'contentSized', height: BASE_CONTENT + 1000 })
		r.send({ type: 'focus', focused: FIELD_LOW, scrollY: 0 })
		r.send({
			type: 'keyboard',
			height: KEYBOARD / 2,
			progress: 0.5,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		r.env = { ...ENV, bottomOffset: RAISED_OFFSET }

		expect(r.send({ type: 'bottomOffsetChanged', scrollY: 0 })).toEqual([])

		const final = r.send({
			type: 'keyboard',
			height: KEYBOARD,
			progress: 1,
			scrollY: 0,
			focused: FIELD_LOW,
		})
		expect(scrolls(final)).toEqual([
			{ type: 'scrollTo', y: RAISED_SCROLL, shouldAnimate: false },
		])
	})
})
