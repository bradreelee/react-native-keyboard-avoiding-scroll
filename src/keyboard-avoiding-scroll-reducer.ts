/**
 * Keyboard avoidance as a reducer.
 *
 * How one avoidance works:
 * 1. Snapshot: when the keyboard opens (or focus moves), record where the
 *    focused input's bottom edge is and the scroll offset at that moment.
 * 2. Target: the input must end `bottomOffset` above the keyboard top. The
 *    overlap past that line, added to the snapshot offset, is the scroll target.
 * 3. Spacer: if the content is too short to scroll that far, grow a spacer at
 *    the end of the content. It is sized for the keyboard's destination
 *    height as soon as a keyboard transition starts, so it is usually ready
 *    before the opening keyboard reaches the input.
 * 4. Wait: a scroll past the current range would be clamped, so the reducer
 *    waits until the measured layout says the content can reach the target.
 *    No frame is counted: every layout report that could change the range
 *    resumes the wait, and the reducer checks the numbers again.
 *
 * The ScrollView's content is exactly the children wrapper followed by the
 * spacer (see KeyboardAvoidingScroll). So a content height equal to the
 * wrapper height plus the laid-out spacer height means the content size has
 * caught up with the spacer. That equation replaces any guess about how many
 * frames layout takes.
 *
 * Re-measuring the focused input lives in useKeyboardAvoidingScroll. This
 * file only turns facts into decisions.
 *
 * Define every function above its first caller. The worklets Babel plugin
 * turns a `'worklet'` function declaration into an assignment, so it is not
 * hoisted, and calling one defined further down throws "is not a function".
 */

/**
 * Ignore sub-pixel overlap so lockstep keyboard frames do not fight the
 * scroll view's own clamping.
 */
const OVERLAP_EPSILON = 0.5

/**
 * 1px guard. A difference of this size is still the same measurement, so it
 * does not count as a change. Applied to spacer layout, available scroll
 * range, scroll position since the snapshot, focused-field height, and
 * keyboard growth after the keyboard has finished opening. A difference of
 * exactly 1px is also inside the guard.
 */
const LAYOUT_EPSILON = 1

export type FocusedField = {
	target: number
	absoluteY: number
	height: number
}

/**
 * Why the reducer needs another turn before it can scroll. Each resume only
 * gives the reducer fresh numbers to check; none of them counts frames.
 *
 * | Reason         | Emitted by                                  | Its resume                    |
 * |----------------|---------------------------------------------|-------------------------------|
 * | focusRemeasure | onFocus, when another field focuses         | Ends the focus wait           |
 * | layoutChanged  | viewport, children or spacer layout, during | Checks the range again        |
 * |                | a range wait                                |                               |
 * | contentSized   | onContentSized, during a range wait         | Re-measures the field, checks |
 *
 * A range wait ends on the first resume that finds the range ready. Every
 * measurement that can make it ready arrives as one of these layout reports,
 * so the wait needs no timer.
 */
export type KeyboardAvoidingWaitReason =
	| 'focusRemeasure'
	| 'layoutChanged'
	| 'contentSized'

export type KeyboardAvoidingEffect =
	| { type: 'scrollTo'; y: number; shouldAnimate: boolean }
	| {
			type: 'wait'
			reason: KeyboardAvoidingWaitReason
			/** Set on a `focusRemeasure` wait; its resume must carry it back. */
			requestId?: number
	  }

export type KeyboardAvoidingEvent =
	| {
			type: 'keyboard'
			height: number
			progress: number
			scrollY: number
			focused: FocusedField | null
	  }
	| {
			/** A keyboard transition started. `targetHeight` is where it ends. */
			type: 'keyboardWillMove'
			targetHeight: number
			scrollY: number
			focused: FocusedField | null
	  }
	| { type: 'focus'; focused: FocusedField | null; scrollY: number }
	| { type: 'viewport'; height: number }
	| { type: 'childrenLaidOut'; height: number }
	| { type: 'spacerLaidOut'; height: number }
	| { type: 'contentSized'; height: number }
	| {
			/**
			 * `env.bottomOffset` changed. The env passed with this event already
			 * carries the new value.
			 */
			type: 'bottomOffsetChanged'
			scrollY: number
	  }
	| {
			type: 'resume'
			waitReason: KeyboardAvoidingWaitReason
			/** The `requestId` of the wait this resume answers, if it had one. */
			requestId?: number
			scrollY: number
			focused: FocusedField | null
	  }

export type KeyboardAvoidingEnv = {
	bottomOffset: number
	windowHeight: number
}

/**
 * - `stable`: no scroll is pending.
 * - `awaitingFocusMeasurement`: focus moved to another field whose position
 *   has not been re-measured yet. Only a `focusRemeasure` resume ends it.
 * - `awaitingScrollRange`: the target is known but the content cannot reach
 *   it yet. Every layout report during it resumes the wait.
 *
 * The phase type says what is being waited for. `pendingScroll` says what
 * happens once the wait is over.
 */
type KeyboardAvoidingPhase =
	| { type: 'stable' }
	| {
			type: 'awaitingFocusMeasurement'
			pendingScroll: PendingScroll
			/**
			 * Which focus measurement ends this wait. Focus can move again before
			 * the previous measurement returns; that late resume must not end the
			 * wait for the field focused after it.
			 */
			requestId: number
	  }
	| { type: 'awaitingScrollRange'; pendingScroll: PendingScroll }

/** The scroll a waiting phase will run when its wait ends. */
type PendingScroll = {
	shouldAnimate: boolean
	/** The keyboard height the scroll was requested for. */
	keyboardHeight: number
}

type KeyboardState = {
	/** The height in the latest keyboard frame. */
	height: number
	progress: number
	/**
	 * Where the latest keyboard transition ends. On Android `height` grows
	 * frame by frame towards it; on iOS the frames already carry it.
	 */
	targetHeight: number
}

type LayoutState = {
	viewportHeight: number
	contentHeight: number
	/** The children wrapper's height. 0 until it has laid out. */
	childrenHeight: number
}

type SpacerState = {
	/** The height the reducer asks for. The adapter renders it. */
	height: number
	/** The height the spacer actually reported in its last layout. */
	laidOutHeight: number
}

type FocusSampleState =
	| { type: 'unobserved' }
	| { type: 'blurred' }
	| { type: 'focused'; target: number; height: number }

type ScrollSnapshot = {
	inputBottomY: number
	scrollY: number
}

export type KeyboardAvoidingState = {
	keyboard: KeyboardState
	layout: LayoutState
	spacer: SpacerState
	focusSample: FocusSampleState
	snapshot: ScrollSnapshot | null
	phase: KeyboardAvoidingPhase
	/** The last `requestId` given to a focus wait. */
	focusRequestId: number
}

type ReducerStep = {
	state: KeyboardAvoidingState
	effects: KeyboardAvoidingEffect[]
}

export type AvoidanceGeometry = {
	targetScrollY: number | null
	spacerHeight: number
	rangeReady: boolean
}

const EMPTY_SPACER: SpacerState = {
	height: 0,
	laidOutHeight: 0,
}

export function createInitialKeyboardAvoidingState(): KeyboardAvoidingState {
	'worklet'

	return {
		keyboard: { height: 0, progress: 0, targetHeight: 0 },
		layout: { viewportHeight: 0, contentHeight: 0, childrenHeight: 0 },
		spacer: EMPTY_SPACER,
		focusSample: { type: 'unobserved' },
		snapshot: null,
		phase: { type: 'stable' },
		focusRequestId: 0,
	}
}

// ---------------------------------------------------------------------------
// Geometry
// ---------------------------------------------------------------------------

/**
 * How far the snapshotted input's bottom edge reaches past the line
 * `bottomOffset` above the keyboard top. Negative when it clears the line.
 */
function calculateOverlap(
	snapshot: ScrollSnapshot,
	keyboardHeight: number,
	env: KeyboardAvoidingEnv,
): number {
	'worklet'

	const keyboardTopY = env.windowHeight - keyboardHeight
	const safeInputBottomY = keyboardTopY - env.bottomOffset
	return snapshot.inputBottomY - safeInputBottomY
}

/**
 * The scroll offset that puts the snapshotted input `bottomOffset` above the
 * keyboard top, or null when the input already clears that line.
 */
function calculateTargetScrollY(
	snapshot: ScrollSnapshot | null,
	keyboardHeight: number,
	env: KeyboardAvoidingEnv,
): number | null {
	'worklet'

	if (snapshot === null) {
		return null
	}

	const overlap = calculateOverlap(snapshot, keyboardHeight, env)
	if (overlap <= OVERLAP_EPSILON) {
		return null
	}

	return Math.max(0, snapshot.scrollY + overlap)
}

/** How far the content can scroll today. Unknown (0) until the viewport is measured. */
function calculateAvailableScrollRange(layout: LayoutState): number {
	'worklet'

	if (layout.viewportHeight <= 0) {
		return 0
	}

	return Math.max(0, layout.contentHeight - layout.viewportHeight)
}

/**
 * How far the content could scroll if the spacer were gone, which is what
 * the scroll range shrinks to when the keyboard closes.
 */
function calculateScrollRangeWithoutSpacer(
	state: Pick<KeyboardAvoidingState, 'layout' | 'spacer'>,
): number {
	'worklet'

	return Math.max(
		0,
		calculateAvailableScrollRange(state.layout) -
			state.spacer.laidOutHeight,
	)
}

/**
 * Whether the reported content height already counts the laid-out spacer.
 * The content is the children wrapper followed by the spacer, so it does
 * exactly when content = children + spacer. Layout reports arrive in any
 * order, and until they agree the content height is from an earlier layout.
 *
 * Before the wrapper has laid out there is nothing to compare with, so the
 * content height is taken as it is.
 */
function contentIncludesSpacer(
	state: Pick<KeyboardAvoidingState, 'layout' | 'spacer'>,
): boolean {
	'worklet'

	const { childrenHeight, contentHeight } = state.layout
	if (childrenHeight <= 0) {
		return true
	}
	const expected = childrenHeight + state.spacer.laidOutHeight
	return Math.abs(contentHeight - expected) <= LAYOUT_EPSILON
}

/**
 * Whether the measurements describe the spacer the reducer asked for: it has
 * laid out at the requested height and the content height includes it.
 * Only then can a new spacer height be derived from them.
 */
function isSpacerSettled(
	state: Pick<KeyboardAvoidingState, 'layout' | 'spacer'>,
): boolean {
	'worklet'

	return (
		state.spacer.height <= state.spacer.laidOutHeight + LAYOUT_EPSILON &&
		contentIncludesSpacer(state)
	)
}

/**
 * The spacer height that lets the content scroll to `sustainedScrollY`.
 * Call only when the spacer is settled.
 */
function calculateNeededSpacerHeight(
	state: Pick<KeyboardAvoidingState, 'layout' | 'spacer'>,
	sustainedScrollY: number,
	availableScrollRange: number,
): number {
	'worklet'

	if (sustainedScrollY <= 0) {
		return 0
	}

	const laidOutHeight = state.spacer.laidOutHeight

	// Without a viewport the range is unknown, so ask for the whole offset.
	if (state.layout.viewportHeight <= 0) {
		return Math.max(laidOutHeight, sustainedScrollY)
	}

	// The content height already includes the laid-out spacer, so only the
	// shortfall is added on top of it. The view wraps its children so the
	// range grows by exactly the spacer height, and this settles in one step.
	// If the range ever grows by less, the next settled turn adds the
	// remaining shortfall.
	const rangeShortfall = sustainedScrollY - availableScrollRange
	return rangeShortfall > LAYOUT_EPSILON
		? laidOutHeight + rangeShortfall
		: laidOutHeight
}

/**
 * Calculates every geometric fact needed by the reducer.
 *
 * `targetScrollY` is for `keyboardHeight`, the height to scroll for now.
 * `spacerHeight` is for the keyboard's destination height as well, and
 * sustains the current scroll position. It grows by any range shortfall.
 * Sizing it for the destination lets every opening frame scroll without
 * waiting for the spacer to catch up.
 *
 * `rangeReady` stays false until that requested spacer has laid out and the
 * content height reflects it, so the reducer never emits a scroll that the
 * ScrollView would clamp.
 */
function calculateAvoidanceGeometry(
	state: Pick<
		KeyboardAvoidingState,
		'keyboard' | 'layout' | 'snapshot' | 'spacer'
	>,
	keyboardHeight: number,
	currentScrollY: number,
	env: KeyboardAvoidingEnv,
): AvoidanceGeometry {
	'worklet'

	const destinationKeyboardHeight = Math.max(
		keyboardHeight,
		state.keyboard.targetHeight,
	)
	if (destinationKeyboardHeight <= 0) {
		return { targetScrollY: null, spacerHeight: 0, rangeReady: true }
	}

	const targetScrollY =
		keyboardHeight > 0
			? calculateTargetScrollY(state.snapshot, keyboardHeight, env)
			: null
	const requiredScrollY = targetScrollY ?? 0
	const destinationScrollY =
		calculateTargetScrollY(
			state.snapshot,
			destinationKeyboardHeight,
			env,
		) ?? 0
	const availableScrollRange = calculateAvailableScrollRange(state.layout)
	// Keep the range for the current offset too. A shorter spacer would make
	// the ScrollView clamp the view back.
	const sustainedScrollY = Math.max(
		requiredScrollY,
		destinationScrollY,
		currentScrollY,
	)

	const spacerSettled = isSpacerSettled(state)
	// While the spacer is unsettled the measurements are mid-update, so keep
	// the request as it is instead of deriving a new one from them.
	const spacerHeight = spacerSettled
		? calculateNeededSpacerHeight(
				state,
				sustainedScrollY,
				availableScrollRange,
			)
		: state.spacer.height

	const spacerGrowing =
		spacerHeight > state.spacer.laidOutHeight + LAYOUT_EPSILON
	const rangeCoversTarget =
		requiredScrollY <= OVERLAP_EPSILON ||
		availableScrollRange + LAYOUT_EPSILON >= requiredScrollY
	const rangeReady = spacerSettled && !spacerGrowing && rangeCoversTarget

	return { targetScrollY, spacerHeight, rangeReady }
}

// ---------------------------------------------------------------------------
// Keyboard lifecycle
// ---------------------------------------------------------------------------

/**
 * What one keyboard frame means, compared with the frame before it. Each kind
 * is one row of the table on `onKeyboard`.
 *
 * - `closed`: the height reached 0.
 * - `closing`: the height shrank and no transition is heading up. Android
 *   delivers these one by one; iOS goes straight to `closed`.
 * - `opened`: the first frame above 0 in this keyboard session.
 * - `growing`: the height grew while the keyboard was still opening, or by
 *   1px or less after it was fully open (measurement jitter).
 * - `grewAfterOpen`: the height grew by more than 1px after the keyboard was
 *   fully open, for example a suggestion bar appearing.
 * - `unchanged`: the same height, or a smaller one while the keyboard stays
 *   open.
 */
type KeyboardFrame =
	| 'closed'
	| 'closing'
	| 'opened'
	| 'growing'
	| 'grewAfterOpen'
	| 'unchanged'

/** The keyboard has finished its opening animation. */
function isKeyboardFullyOpen(keyboard: KeyboardState): boolean {
	'worklet'

	return keyboard.progress >= 1
}

function classifyKeyboardFrame(
	previous: KeyboardState,
	height: number,
): KeyboardFrame {
	'worklet'

	if (height <= 0) {
		return 'closed'
	}
	if (previous.height <= 0) {
		return 'opened'
	}
	if (height < previous.height && previous.targetHeight <= 0) {
		return 'closing'
	}
	if (height <= previous.height) {
		return 'unchanged'
	}
	return isKeyboardFullyOpen(previous) &&
		height > previous.height + LAYOUT_EPSILON
		? 'grewAfterOpen'
		: 'growing'
}

// ---------------------------------------------------------------------------
// State helpers
// ---------------------------------------------------------------------------

function takeSnapshot(
	state: KeyboardAvoidingState,
	focused: FocusedField | null,
	scrollY: number,
): KeyboardAvoidingState {
	'worklet'

	if (focused === null) {
		return { ...state, snapshot: null }
	}

	return {
		...state,
		snapshot: {
			inputBottomY: focused.absoluteY + focused.height,
			scrollY,
		},
	}
}

function applySpacerHeight(
	state: KeyboardAvoidingState,
	spacerHeight: number,
): KeyboardAvoidingState {
	'worklet'

	if (spacerHeight === state.spacer.height) {
		return state
	}

	return { ...state, spacer: { ...state.spacer, height: spacerHeight } }
}

/**
 * Folds a new scroll request into the scroll that is already pending, if any.
 * Once a pending scroll is animated it stays animated even if a later request
 * asks for a snap. The latest keyboard height replaces the pending one, even
 * when the keyboard shrank.
 */
function updatePendingScroll(
	phase: KeyboardAvoidingPhase,
	shouldAnimate: boolean,
	keyboardHeight: number,
): PendingScroll {
	'worklet'

	const alreadyAnimated =
		phase.type !== 'stable' && phase.pendingScroll.shouldAnimate
	return {
		shouldAnimate: alreadyAnimated || shouldAnimate,
		keyboardHeight,
	}
}

// ---------------------------------------------------------------------------
// Scroll requests
// ---------------------------------------------------------------------------

/**
 * Enters or stays in the range wait. Nothing is scheduled: the layout reports
 * that can make the range ready resume the wait when they arrive.
 */
function waitForScrollRange(
	next: KeyboardAvoidingState,
	pendingScroll: PendingScroll,
): ReducerStep {
	'worklet'

	return {
		state: { ...next, phase: { type: 'awaitingScrollRange', pendingScroll } },
		effects: [],
	}
}

/**
 * A keyboard frame or a resize of the same focused field asks to avoid the
 * keyboard with the current snapshot. The spacer is resized first, then:
 *
 * 1. A focus change is still being measured: keep waiting for it. The latest
 *    keyboard height and animation are carried into the phase, so the scroll
 *    that follows the measurement uses them.
 * 2. No avoidance is needed: no effects.
 *    - no input is focused
 *    - the input already clears the keyboard
 *    - the overlap is 0.5px or less
 * 3. The range cannot reach the target yet: `awaitingScrollRange`. The
 *    layout reports that follow the spacer change resume it.
 * 4. Otherwise: `scrollTo`, and the phase is stable again.
 *
 * `deferSpacerGrowth` is for a focus update that reports a resized field. The
 * field's new height reaches `layout.contentHeight` a turn later, so the range
 * measured now is short by exactly that growth, and a spacer sized from it
 * would cover the same shortfall a second time. The spacer keeps its height
 * and the shortfall is settled by the `contentSized` resume, which sees the
 * fresh content height.
 */
function requestScroll(
	state: KeyboardAvoidingState,
	keyboardHeight: number,
	/**
	 * if requestScroll is called in each keyboard frame, shouldAnimate is false,
	 * since each keyboard frame can already be interpreted as an animation frame
	 */
	shouldAnimate: boolean,
	scrollY: number,
	env: KeyboardAvoidingEnv,
	deferSpacerGrowth: boolean,
): ReducerStep {
	'worklet'

	const geometry = calculateAvoidanceGeometry(
		state,
		keyboardHeight,
		scrollY,
		env,
	)
	const spacerHeight =
		deferSpacerGrowth && geometry.spacerHeight > state.spacer.height
			? state.spacer.height
			: geometry.spacerHeight
	const next = applySpacerHeight(state, spacerHeight)
	const phase = next.phase

	if (phase.type === 'awaitingFocusMeasurement') {
		return {
			state: {
				...next,
				phase: {
					type: 'awaitingFocusMeasurement',
					pendingScroll: updatePendingScroll(
						phase,
						shouldAnimate,
						keyboardHeight,
					),
					requestId: phase.requestId,
				},
			},
			effects: [],
		}
	}

	if (geometry.targetScrollY === null || geometry.targetScrollY === 0) {
		return { state: next, effects: [] }
	}

	if (!geometry.rangeReady) {
		return waitForScrollRange(
			next,
			updatePendingScroll(phase, shouldAnimate, keyboardHeight),
		)
	}

	// This scroll fulfils any range wait, so the resume already scheduled for
	// it must find nothing to do.
	return {
		state: { ...next, phase: { type: 'stable' } },
		effects: [
			{ type: 'scrollTo', y: geometry.targetScrollY, shouldAnimate },
		],
	}
}

/**
 * Focus moved to another field. Its position is measured on the next turn,
 * so the snapshot taken now may be stale and scrolling with it could aim at
 * the wrong place. Resize the spacer and wait for `focusRemeasure`; the
 * resume scrolls with the fresh measurement, always animated.
 */
function waitForFocusRemeasure(
	state: KeyboardAvoidingState,
	keyboardHeight: number,
	scrollY: number,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	const geometry = calculateAvoidanceGeometry(
		state,
		keyboardHeight,
		scrollY,
		env,
	)
	const next = applySpacerHeight(state, geometry.spacerHeight)
	const requestId = state.focusRequestId + 1

	return {
		state: {
			...next,
			focusRequestId: requestId,
			phase: {
				type: 'awaitingFocusMeasurement',
				pendingScroll: updatePendingScroll(
					next.phase,
					true,
					keyboardHeight,
				),
				requestId,
			},
		},
		effects: [{ type: 'wait', reason: 'focusRemeasure', requestId }],
	}
}

/**
 * Whether a resume may replace the snapshot with the measurement it carries.
 *
 * - `focusRemeasure`: the fresh measurement is the reason for the wait.
 * - No snapshot yet: there is nothing to keep.
 * - The view has not scrolled since the snapshot: the measurement is taken
 *   at the same offset, so it is a better baseline.
 *
 * Otherwise keep the old snapshot. After a `scrollTo` the measured absoluteY
 * can lag the scroll, and measuring again would count the overlap twice.
 */
function canRetakeSnapshot(
	snapshot: ScrollSnapshot | null,
	scrollY: number,
	waitReason: KeyboardAvoidingWaitReason,
): boolean {
	'worklet'

	return (
		waitReason === 'focusRemeasure' ||
		snapshot === null ||
		Math.abs(scrollY - snapshot.scrollY) <= LAYOUT_EPSILON
	)
}

/**
 * Retry a waiting scroll now that layout or a fresh focus measurement is in.
 *
 * If the focus measurement finishes while the keyboard is still opening, the
 * scroll aims at the mid-open keyboard. That is fine: the phase is stable
 * again, so the next growing keyboard frame scrolls further through
 * `requestScroll`.
 */
function resumeWaitingScroll(
	state: KeyboardAvoidingState,
	scrollY: number,
	focused: FocusedField | null,
	waitReason: KeyboardAvoidingWaitReason,
	requestId: number | undefined,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	const phase = state.phase
	if (phase.type === 'stable') {
		return { state, effects: [] }
	}

	// A focus measurement only ends the focus wait it was requested for. One
	// that comes back after focus moved again is stale, and the measurement
	// for the newer field is still on its way.
	if (
		waitReason === 'focusRemeasure' &&
		(phase.type !== 'awaitingFocusMeasurement' ||
			requestId !== phase.requestId)
	) {
		return { state, effects: [] }
	}

	// Layout resumes cannot end a focus wait: the snapshot is still stale.
	if (
		phase.type === 'awaitingFocusMeasurement' &&
		waitReason !== 'focusRemeasure'
	) {
		return { state, effects: [] }
	}

	const pendingScroll = phase.pendingScroll

	// Once fully open the live height is final. Before that, aim for at
	// least the height the wait was requested for.
	const keyboardHeight =
		isKeyboardFullyOpen(state.keyboard)
			? state.keyboard.height
			: Math.max(state.keyboard.height, pendingScroll.keyboardHeight)

	const snapshotted = canRetakeSnapshot(state.snapshot, scrollY, waitReason)
		? takeSnapshot(state, focused, scrollY)
		: state

	const geometry = calculateAvoidanceGeometry(
		snapshotted,
		keyboardHeight,
		scrollY,
		env,
	)
	const next = applySpacerHeight(snapshotted, geometry.spacerHeight)
	if (!geometry.rangeReady) {
		return waitForScrollRange(next, pendingScroll)
	}

	const cleared: KeyboardAvoidingState = {
		...next,
		phase: { type: 'stable' },
	}
	if (geometry.targetScrollY === null) {
		return { state: cleared, effects: [] }
	}

	// Opening frames skip the animation because the keyboard itself is moving.
	// A scroll that lands after the keyboard stopped has nothing to move with,
	// so it animates.
	const keyboardSettled = isKeyboardFullyOpen(state.keyboard)
	return {
		state: cleared,
		effects: [
			{
				type: 'scrollTo',
				y: geometry.targetScrollY,
				shouldAnimate: pendingScroll.shouldAnimate || keyboardSettled,
			},
		],
	}
}

// ---------------------------------------------------------------------------
// Event handlers
// ---------------------------------------------------------------------------

/**
 * A layout report changes one of the numbers the range check reads. If a
 * scroll is waiting for range, check it again with the new numbers.
 */
function onLayoutReported(next: KeyboardAvoidingState): ReducerStep {
	'worklet'

	if (next.phase.type === 'awaitingScrollRange') {
		return {
			state: next,
			effects: [{ type: 'wait', reason: 'layoutChanged' }],
		}
	}

	return { state: next, effects: [] }
}

/**
 * A new content height may be what a scroll waiting for range needs. The
 * field may have moved with it, so the resume re-measures the field first.
 */
function onContentSized(
	state: KeyboardAvoidingState,
	height: number,
): ReducerStep {
	'worklet'

	const next: KeyboardAvoidingState = {
		...state,
		layout: { ...state.layout, contentHeight: height },
	}

	if (state.phase.type === 'awaitingScrollRange') {
		return {
			state: next,
			effects: [{ type: 'wait', reason: 'contentSized' }],
		}
	}

	return { state: next, effects: [] }
}

/**
 * Focus updates arrive both when focus moves and when the focused field is
 * re-measured. Only two of them avoid the keyboard, and only while it is open:
 *
 * - Another field is focused: wait for its fresh measurement.
 * - The same field changed height: its measurement is already fresh, so ask
 *   for a scroll right away. If a focus change is still being measured,
 *   `requestScroll` keeps that wait.
 *
 * Either way the new measurement becomes the snapshot. Keyboard frames that
 * follow use it instead of the one taken when the keyboard opened.
 */
function onFocus(
	state: KeyboardAvoidingState,
	event: Extract<KeyboardAvoidingEvent, { type: 'focus' }>,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	const focused = event.focused
	if (focused === null) {
		return {
			state: { ...state, focusSample: { type: 'blurred' } },
			effects: [],
		}
	}

	const previous = state.focusSample
	const next: KeyboardAvoidingState = {
		...state,
		focusSample: {
			type: 'focused',
			target: focused.target,
			height: focused.height,
		},
	}

	if (state.keyboard.height <= 0) {
		return { state: next, effects: [] }
	}

	const sameField =
		previous.type === 'focused' && previous.target === focused.target
	const sameFieldResized =
		sameField && Math.abs(previous.height - focused.height) > LAYOUT_EPSILON
	if (sameField && !sameFieldResized) {
		return { state: next, effects: [] }
	}

	const snapshotted = takeSnapshot(next, focused, event.scrollY)
	if (!sameField) {
		return waitForFocusRemeasure(
			snapshotted,
			state.keyboard.height,
			event.scrollY,
			env,
		)
	}

	return requestScroll(
		snapshotted,
		state.keyboard.height,
		false,
		event.scrollY,
		env,
		true,
	)
}

/**
 * A closing keyboard frame (Android delivers them one by one; iOS jumps
 * straight to 0). When the keyboard is gone the spacer goes too, and any
 * offset inside it would be clamped in one jump. So while the keyboard closes,
 * bring the view down with it: the input keeps its distance above the
 * keyboard top, and the view stops at the range without the spacer.
 *
 * A field that ends within `bottomOffset` of the window bottom cannot keep
 * that distance even from a closed keyboard: the line it follows ends above
 * the range without the spacer, and that excess would be clamped in one jump
 * when the spacer goes. So the excess shrinks with the keyboard's progress and
 * is gone when the keyboard is, and the view lands on the range then.
 *
 * The view never moves up here, so an offset the user scrolled to below that
 * position is left alone. No snapshot means no reference to follow, so the
 * clamp on close is left to happen as before.
 */
function followClosingKeyboard(
	state: KeyboardAvoidingState,
	keyboardHeight: number,
	scrollY: number,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	const snapshot = state.snapshot
	if (snapshot === null) {
		return { state, effects: [] }
	}

	const rangeWithoutSpacer = calculateScrollRangeWithoutSpacer(state)
	const followScrollY = (height: number) =>
		snapshot.scrollY + calculateOverlap(snapshot, height, env)
	const excessWhenClosed = Math.max(0, followScrollY(0) - rangeWithoutSpacer)
	const closingScrollY = Math.max(
		rangeWithoutSpacer,
		followScrollY(keyboardHeight) -
			excessWhenClosed * (1 - state.keyboard.progress),
	)
	if (closingScrollY >= scrollY - LAYOUT_EPSILON) {
		return { state, effects: [] }
	}

	return {
		state,
		effects: [
			{ type: 'scrollTo', y: closingScrollY, shouldAnimate: false },
		],
	}
}

/** Everything the keyboard session built is dropped when it closes. */
function closeKeyboard(state: KeyboardAvoidingState): ReducerStep {
	'worklet'

	return {
		state: {
			...state,
			keyboard: { ...state.keyboard, targetHeight: 0 },
			snapshot: null,
			spacer: EMPTY_SPACER,
			phase: { type: 'stable' },
		},
		effects: [],
	}
}

/**
 * A keyboard transition started and its destination height is known before
 * any frame moves. Resize the spacer for that height now, so the opening
 * frames find the range ready and can scroll along with the keyboard.
 *
 * Nothing scrolls here: the keyboard has not moved yet. If the keyboard is
 * still closed, this also takes the session's first snapshot, which the first
 * frame takes again with the same values.
 */
function onKeyboardWillMove(
	state: KeyboardAvoidingState,
	event: Extract<KeyboardAvoidingEvent, { type: 'keyboardWillMove' }>,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	const withTarget: KeyboardAvoidingState = {
		...state,
		keyboard: { ...state.keyboard, targetHeight: event.targetHeight },
	}
	if (event.targetHeight <= 0) {
		return { state: withTarget, effects: [] }
	}

	const snapshotted =
		state.keyboard.height <= 0
			? takeSnapshot(withTarget, event.focused, event.scrollY)
			: withTarget
	const geometry = calculateAvoidanceGeometry(
		snapshotted,
		state.keyboard.height,
		event.scrollY,
		env,
	)

	return {
		state: applySpacerHeight(snapshotted, geometry.spacerHeight),
		effects: [],
	}
}

/**
 * `bottomOffset` changed, for example because it depends on a view that was
 * measured after the input got focus. Every other event reads the offset from
 * the env it is reduced with, so only a fully open keyboard with nothing
 * pending would keep the input where the old offset put it:
 *
 * - Keyboard closed: nothing to avoid.
 * - Keyboard still opening: the next frame aims with the new offset.
 * - A wait is pending: its resume aims with the new offset.
 *
 * Otherwise the snapshot is aimed again with the new offset. The view only
 * moves up: a smaller offset leaves the input further above the keyboard than
 * needed, which hides nothing, and moving the content then would be a jump
 * the user did not cause.
 *
 * The content can still move down when the offset shrinks, without any effect
 * from here. When the view the offset follows (a CTA below the ScrollView)
 * takes layout space, shrinking it makes the viewport taller by the same
 * amount, so the scroll range shrinks and the ScrollView clamps its offset.
 * The clamp is at most the shrink, so the input moves down with the CTA top
 * and stays above it.
 */
function onBottomOffsetChanged(
	state: KeyboardAvoidingState,
	scrollY: number,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	if (
		state.keyboard.height <= 0 ||
		!isKeyboardFullyOpen(state.keyboard) ||
		state.phase.type !== 'stable'
	) {
		return { state, effects: [] }
	}

	const targetScrollY = calculateTargetScrollY(
		state.snapshot,
		state.keyboard.height,
		env,
	)
	if (targetScrollY === null || targetScrollY <= scrollY + LAYOUT_EPSILON) {
		return { state, effects: [] }
	}

	return requestScroll(state, state.keyboard.height, true, scrollY, env, false)
}

/**
 * Keyboard height handling:
 *
 * | Situation                                      | requestScroll | shouldAnimate |
 * |------------------------------------------------|---------------|---------------|
 * | Opens immediately at its final height          | yes           | true          |
 * | Height increases during the opening animation  | yes           | false         |
 * | Height remains equal                           | no            | —             |
 * | Height decreases, keyboard stays open          | no            | —             |
 * | Height decreases while closing (Android)       | follows down  | false         |
 * | Height grows by more than 1px after fully open | yes           | true          |
 * | Closes                                         | no            | —             |
 *
 * Opening frames use non-animated scrollTo calls because the keyboard animation
 * already provides frame-by-frame movement. Starting a new scroll animation on
 * every frame would repeatedly interrupt the previous one.
 *
 * An increase of 1px or less after opening is treated as measurement jitter.
 *
 * Snapshot lifecycle:
 *
 * | Trigger                                 | Owner               | Snapshot                         |
 * |-----------------------------------------|---------------------|----------------------------------|
 * | Keyboard transition starts while closed | onKeyboardWillMove  | Creates the session baseline.    |
 * | Keyboard first opens                    | onKeyboard          | Takes the baseline again.        |
 * | Focus target or measured height changes | onFocus             | Replaces the baseline.           |
 * | A pending wait resumes                  | resumeWaitingScroll | Replaces it if canRetakeSnapshot.|
 * | Keyboard closes                         | closeKeyboard       | Clears it.                       |
 *
 * Every other keyboard frame reuses the current snapshot. The target is
 * computed from the input position before any avoidance scroll, so it stays
 * stable while the keyboard animates.
 */
function onKeyboard(
	state: KeyboardAvoidingState,
	event: Extract<KeyboardAvoidingEvent, { type: 'keyboard' }>,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	const frame = classifyKeyboardFrame(state.keyboard, event.height)
	const next: KeyboardAvoidingState = {
		...state,
		keyboard: {
			...state.keyboard,
			height: event.height,
			progress: event.progress,
		},
	}

	switch (frame) {
		case 'closed':
			return closeKeyboard(next)
		case 'closing':
			return followClosingKeyboard(next, event.height, event.scrollY, env)
		case 'unchanged':
			return { state: next, effects: [] }
		case 'opened':
			return requestScroll(
				takeSnapshot(next, event.focused, event.scrollY),
				event.height,
				isKeyboardFullyOpen(next.keyboard),
				event.scrollY,
				env,
				false,
			)
		case 'growing':
		case 'grewAfterOpen':
			return requestScroll(
				next,
				event.height,
				frame === 'grewAfterOpen',
				event.scrollY,
				env,
				false,
			)
		default: {
			const _never: never = frame
			return _never
		}
	}
}

/**
 * One step of the avoid-keyboard reducer.
 *
 * Facts arrive as events (keyboard frame, focus, layout). Observable outcomes
 * leave as effects (scroll, or "try again once X has settled"). Spacer height
 * stays on the state the adapter already reads.
 * A scroll is emitted only once the content can already reach that offset:
 * growing the spacer and scrolling in the same step would be clamped.
 */
export function reduceKeyboardAvoidingScroll(
	state: KeyboardAvoidingState,
	event: KeyboardAvoidingEvent,
	env: KeyboardAvoidingEnv,
): ReducerStep {
	'worklet'

	switch (event.type) {
		case 'keyboard':
			return onKeyboard(state, event, env)
		case 'keyboardWillMove':
			return onKeyboardWillMove(state, event, env)
		case 'focus':
			return onFocus(state, event, env)
		case 'viewport':
			return onLayoutReported({
				...state,
				layout: { ...state.layout, viewportHeight: event.height },
			})
		case 'childrenLaidOut':
			return onLayoutReported({
				...state,
				layout: { ...state.layout, childrenHeight: event.height },
			})
		case 'spacerLaidOut':
			return onLayoutReported({
				...state,
				spacer: { ...state.spacer, laidOutHeight: event.height },
			})
		case 'contentSized':
			return onContentSized(state, event.height)
		case 'bottomOffsetChanged':
			return onBottomOffsetChanged(state, event.scrollY, env)
		case 'resume':
			return resumeWaitingScroll(
				state,
				event.scrollY,
				event.focused,
				event.waitReason,
				event.requestId,
				env,
			)
		default:
			const _never: never = event
			return _never
	}
}
