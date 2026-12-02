import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { findNodeHandle, type LayoutChangeEvent } from 'react-native'
import {
	type FocusedInputLayoutChangedEvent,
	useKeyboardHandler,
	useReanimatedFocusedInput,
	useReanimatedKeyboardAnimation,
	useWindowDimensions,
} from 'react-native-keyboard-controller'
import Animated, {
	scrollTo,
	useAnimatedReaction,
	useAnimatedRef,
	useAnimatedStyle,
	useScrollOffset,
	useSharedValue,
} from 'react-native-reanimated'
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets'
import {
	type FocusedField,
	type KeyboardAvoidingEffect,
	type KeyboardAvoidingEvent,
	type KeyboardAvoidingWaitReason,
	createInitialKeyboardAvoidingState,
	reduceKeyboardAvoidingScroll,
} from './keyboard-avoiding-scroll-reducer'
import type { KeyboardAvoidingStep } from './keyboard-avoiding-recording'

/**
 * Whether a `wait` re-measures the focused input before its `resume`. No
 * wait counts frames: the reducer resumes on the layout reports themselves
 * and checks the measured numbers (see `KeyboardAvoidingWaitReason`).
 */
const REMEASURES_FOCUS: Record<KeyboardAvoidingWaitReason, boolean> = {
	// The new field's position is unknown until it is re-measured.
	focusRemeasure: true,
	// A resized field may also have moved with the new content height.
	contentSized: true,
	// The viewport, children or spacer changed; the field did not move.
	layoutChanged: false,
}

type UseKeyboardAvoidingScrollParams = {
	bottomOffset: number
	/**
	 * Called on the JS thread after every reducer turn. Meant for recording a
	 * session on a device and replaying it in a test; while it is set, every
	 * keyboard frame also hops to the JS thread.
	 */
	onReducerStep?: (step: KeyboardAvoidingStep) => void
}

export function useKeyboardAvoidingScroll({
	bottomOffset,
	onReducerStep,
}: UseKeyboardAvoidingScrollParams) {
	const { send, scrollViewAnimatedRef, spacerStyle, syncScrollViewTarget } =
		useKeyboardAvoidingActor({ bottomOffset, onReducerStep })

	const handleLayout = useCallback(
		(event: LayoutChangeEvent) => {
			syncScrollViewTarget()
			send({
				type: 'viewport',
				height: event.nativeEvent.layout.height,
			})
		},
		[send, syncScrollViewTarget],
	)

	const handleChildrenLayout = useCallback(
		(event: LayoutChangeEvent) => {
			send({
				type: 'childrenLaidOut',
				height: event.nativeEvent.layout.height,
			})
		},
		[send],
	)

	const handleSpacerLayout = useCallback(
		(event: LayoutChangeEvent) => {
			send({
				type: 'spacerLaidOut',
				height: event.nativeEvent.layout.height,
			})
		},
		[send],
	)

	const handleContentSizeChange = useCallback(
		(_width: number, height: number) => {
			send({ type: 'contentSized', height })
		},
		[send],
	)

	return {
		handleChildrenLayout,
		handleContentSizeChange,
		handleLayout,
		handleSpacerLayout,
		scrollViewAnimatedRef,
		spacerStyle,
	}
}

/**
 * Runs the keyboard avoiding reducer on the UI thread and carries out its
 * effects.
 *
 * Thread hops:
 * - Keyboard frames and focus changes are observed on the UI thread and
 * dispatched directly.
 * - Layout callbacks arrive on the JS thread and hop to the UI thread through
 *   `send`.
 * - A `scrollTo` effect runs on the UI thread. A `wait` effect hops to the JS
 *   thread, re-measures the focused input if `REMEASURES_FOCUS` says so, then
 *   hops back as a `resume` event.
 */
function useKeyboardAvoidingActor({
	bottomOffset,
	onReducerStep,
}: UseKeyboardAvoidingScrollParams) {
	const { height: windowHeight } = useWindowDimensions()
	const { input, update: updateFocusedInputAsync } =
		useReanimatedFocusedInput()
	const { height: reanimatedKeyboardHeight, progress: keyboardProgress } =
		useReanimatedKeyboardAnimation()
	const scrollViewAnimatedRef = useAnimatedRef<Animated.ScrollView>()

	const scrollOffset = useScrollOffset(scrollViewAnimatedRef)
	/**
	 * Native tag of this ScrollView. keyboard-controller reports the tag of
	 * the ScrollView that holds the focused input, so inputs inside any other
	 * ScrollView (another screen still mounted in a stack, a modal) are seen
	 * as no focus at all and never move this one.
	 */
	const scrollViewTarget = useSharedValue<number | null>(null)
	const syncScrollViewTarget = useCallback(() => {
		scrollViewTarget.value = findNodeHandle(scrollViewAnimatedRef.current)
	}, [scrollViewAnimatedRef, scrollViewTarget])
	const ownFocusedField = useCallback(
		(focused: FocusedInputLayoutChangedEvent | null) => {
			'worklet'
			return toFocusedField(focused, scrollViewTarget.value)
		},
		[scrollViewTarget],
	)
	const machineState = useSharedValue(createInitialKeyboardAvoidingState())
	const publishResumeOnUIRef = useRef<
		(reason: KeyboardAvoidingWaitReason, requestId?: number) => void
	>(() => {})

	const resume = useCallback(
		(waitReason: KeyboardAvoidingWaitReason, requestId?: number) => {
			publishResumeOnUIRef.current(waitReason, requestId)
		},
		[],
	)

	const remeasureThenResumeAsync = useCallback(
		async (waitReason: KeyboardAvoidingWaitReason, requestId?: number) => {
			try {
				await updateFocusedInputAsync()
				resume(waitReason, requestId)
			} catch {
				// The original callback wrapper swallowed this rejection.
			}
		},
		[resume, updateFocusedInputAsync],
	)

	/** Carries out one `wait` effect as `REMEASURES_FOCUS` describes. */
	const scheduleWaitOnJS = useCallback(
		(waitReason: KeyboardAvoidingWaitReason, requestId?: number) => {
			if (REMEASURES_FOCUS[waitReason]) {
				void remeasureThenResumeAsync(waitReason, requestId)
				return
			}
			resume(waitReason, requestId)
		},
		[remeasureThenResumeAsync, resume],
	)

	const runEffectOnUI = useCallback((effect: KeyboardAvoidingEffect) => {
		'worklet'

		switch (effect.type) {
			case 'scrollTo':
				scrollTo(
					scrollViewAnimatedRef,
					0,
					effect.y,
					effect.shouldAnimate,
				)
				return
			case 'wait':
				scheduleOnRN(scheduleWaitOnJS, effect.reason, effect.requestId)
				return
			default: {
				const _never: never = effect
				return _never
			}
		}
	}, [scheduleWaitOnJS, scrollViewAnimatedRef])

	// The listener is read through a ref so a new function on every render
	// does not recreate dispatchOnUI. Only whether one is set is captured.
	const onReducerStepRef = useRef(onReducerStep)
	useLayoutEffect(() => {
		onReducerStepRef.current = onReducerStep
	}, [onReducerStep])
	const reportsSteps = onReducerStep !== undefined
	const reportStepOnJS = useCallback((step: KeyboardAvoidingStep) => {
		onReducerStepRef.current?.(step)
	}, [])

	const dispatchOnUI = useCallback((event: KeyboardAvoidingEvent) => {
		'worklet'

		const before = machineState.value
		const env = { bottomOffset, windowHeight }
		const result = reduceKeyboardAvoidingScroll(before, event, env)
		machineState.value = result.state
		if (reportsSteps) {
			scheduleOnRN(reportStepOnJS, {
				before,
				event,
				env,
				state: result.state,
				effects: result.effects,
			})
		}
		for (const effect of result.effects) {
			runEffectOnUI(effect)
		}
	}, [
		bottomOffset,
		machineState,
		reportStepOnJS,
		reportsSteps,
		runEffectOnUI,
		windowHeight,
	])

	const publishResumeOnUI = useCallback((
		waitReason: KeyboardAvoidingWaitReason,
		requestId: number | undefined,
	) => {
		'worklet'

		dispatchOnUI({
			type: 'resume',
			waitReason,
			requestId,
			scrollY: scrollOffset.value,
			focused: ownFocusedField(input.value),
		})
	}, [dispatchOnUI, input, ownFocusedField, scrollOffset])

	// The callbacks form a cycle: scheduleWaitOnJS -> publishResumeOnUI ->
	// dispatchOnUI -> runEffectOnUI -> scheduleWaitOnJS. scheduleWaitOnJS is
	// created first, so it cannot list publishResumeOnUI as a dependency. It
	// reads this ref instead, refreshed after each commit that changes it.
	// A resume that arrives before that goes through the previous callback,
	// which reduces into the same state with the previous env.
	useLayoutEffect(() => {
		publishResumeOnUIRef.current = (reason, requestId) => {
			scheduleOnUI(publishResumeOnUI, reason, requestId)
		}
	}, [publishResumeOnUI])

	const send = useCallback(
		(event: KeyboardAvoidingEvent) => {
			scheduleOnUI(dispatchOnUI, event)
		},
		[dispatchOnUI],
	)

	// Every event is reduced with the bottomOffset of the render that created
	// dispatchOnUI. A change alone sends no event, so tell the reducer, which
	// aims again if the keyboard is open and nothing else will.
	const previousBottomOffsetRef = useRef(bottomOffset)
	useEffect(() => {
		if (previousBottomOffsetRef.current === bottomOffset) {
			return
		}
		previousBottomOffsetRef.current = bottomOffset
		scheduleOnUI(() => {
			'worklet'
			dispatchOnUI({
				type: 'bottomOffsetChanged',
				scrollY: scrollOffset.value,
			})
		})
	}, [bottomOffset, dispatchOnUI, scrollOffset])

	useAnimatedReaction(
		() => ({
			height: Math.abs(reanimatedKeyboardHeight.value),
			progress: keyboardProgress.value,
		}),
		current => {
			dispatchOnUI({
				type: 'keyboard',
				height: current.height,
				progress: current.progress,
				scrollY: scrollOffset.value,
				focused: ownFocusedField(input.value),
			})
		},
	)

	useAnimatedReaction(
		() => input.value,
		current => {
			dispatchOnUI({
				type: 'focus',
				focused: ownFocusedField(current),
				scrollY: scrollOffset.value,
			})
		},
	)

	// `onStart` carries the destination height before any frame moves, on both
	// platforms. The frames above carry the current height, which on Android
	// only reaches the destination at the end of the animation.
	useKeyboardHandler(
		{
			onStart: event => {
				'worklet'
				dispatchOnUI({
					type: 'keyboardWillMove',
					targetHeight: event.height,
					scrollY: scrollOffset.value,
					focused: ownFocusedField(input.value),
				})
			},
		},
		[dispatchOnUI, input, ownFocusedField, scrollOffset],
	)

	const spacerStyle = useAnimatedStyle(() => ({
		height: machineState.value.spacer.height,
	}))

	return { send, scrollViewAnimatedRef, spacerStyle, syncScrollViewTarget }
}

function toFocusedField(
	focused: FocusedInputLayoutChangedEvent | null,
	scrollViewTarget: number | null,
): FocusedField | null {
	'worklet'

	if (focused !== null && focused.parentScrollViewTarget !== scrollViewTarget) {
		return null
	}

	if (focused === null) {
		return null
	}

	return {
		target: focused.target,
		absoluteY: focused.layout.absoluteY,
		height: focused.layout.height,
	}
}
