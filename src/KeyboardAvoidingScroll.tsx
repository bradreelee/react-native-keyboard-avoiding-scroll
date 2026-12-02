import {
	useCallback,
	useState,
	type ComponentProps,
	type ComponentRef,
	type ComponentType,
	type ReactNode,
	type Ref,
} from 'react'
import {
	StyleSheet,
	View,
	type LayoutChangeEvent,
	type ScrollViewProps,
	type StyleProp,
	type ViewStyle,
} from 'react-native'
import Animated from 'react-native-reanimated'
import { useKeyboardAvoidingScroll } from './use-keyboard-avoiding-scroll'
import type { KeyboardAvoidingStep } from './keyboard-avoiding-recording'

/**
 * ScrollView props this component cannot honour:
 * - `horizontal`: keyboard avoidance is vertical only.
 * - `stickyHeaderIndices`, `StickyHeaderComponent`: the children are wrapped
 *   in one view, so every index would point at the wrong view.
 * - `automaticallyAdjustKeyboardInsets`: iOS would avoid the keyboard a
 *   second time on top of this component.
 * - `contentContainerStyle`: redefined below; it styles the children wrapper.
 */
type OmittedScrollViewProps =
	| 'horizontal'
	| 'stickyHeaderIndices'
	| 'StickyHeaderComponent'
	| 'automaticallyAdjustKeyboardInsets'
	| 'contentContainerStyle'
	| 'children'
	| 'style'

/**
 * A component that renders React Native's ScrollView and forwards its ref to
 * it, such as react-native-gesture-handler's `ScrollView`.
 */
export type ScrollViewComponentType = ComponentType<ScrollViewProps>

/**
 * What `ref` points at: the `Animated.ScrollView` by default, or whatever ref
 * `ScrollViewComponent` exposes when one is passed.
 */
export type KeyboardAvoidingScrollRef<
	C extends ScrollViewComponentType | undefined = undefined,
> = C extends ScrollViewComponentType
	? ComponentRef<C>
	: ComponentRef<typeof Animated.ScrollView>

/** The props of `ScrollViewComponent`, or ScrollView's own props without one. */
type PassedThroughProps<C extends ScrollViewComponentType | undefined> =
	C extends ScrollViewComponentType ? ComponentProps<C> : ScrollViewProps

export type KeyboardAvoidingScrollProps<
	C extends ScrollViewComponentType | undefined = undefined,
> = Omit<PassedThroughProps<C>, OmittedScrollViewProps | 'ref'> & {
	/** Distance in points to keep between the focused input and the keyboard top. */
	bottomOffset?: number
	children: ReactNode
	/** Applied to the view that wraps `children`, so they lay out as in a plain ScrollView. */
	contentContainerStyle?: StyleProp<ViewStyle>
	/** Style of the outer view that holds the ScrollView. */
	style?: StyleProp<ViewStyle>
	/** Style of the ScrollView itself. */
	scrollViewStyle?: StyleProp<ViewStyle>
	/**
	 * Rendered instead of React Native's ScrollView, for example
	 * react-native-gesture-handler's `ScrollView` so scrolling works together
	 * with its gestures. It must render a ScrollView and forward its ref to it.
	 * Its own props are accepted and passed through.
	 *
	 * Pass a stable component (defined at module level). Passing a different
	 * one remounts the ScrollView.
	 */
	ScrollViewComponent?: C
	/** The underlying ScrollView, for `scrollTo`, `scrollToEnd` and so on. */
	ref?: Ref<KeyboardAvoidingScrollRef<C>>
	/**
	 * Called on the JS thread after every reducer turn, with the state before
	 * and after, the event, the env and the effects. Collect the steps on a
	 * device, turn them into a recording with `createKeyboardAvoidingRecording`
	 * and replay it in a test with `replayKeyboardAvoidingRecording`.
	 * For development: while it is set, every keyboard frame also hops to the
	 * JS thread.
	 */
	onReducerStep?: (step: KeyboardAvoidingStep) => void
}

/** The props as the implementation reads them, whatever `C` is. */
type ImplementationProps = Omit<
	KeyboardAvoidingScrollProps,
	'ScrollViewComponent' | 'ref'
> & {
	ScrollViewComponent?: ScrollViewComponentType
	ref?: Ref<unknown>
}

/** Rendered as the ScrollView. Takes the props this component passes on. */
type AnimatedScrollViewType = ComponentType<
	ScrollViewProps & { ref?: Ref<unknown> }
>

/**
 * Each custom component is wrapped once, so every KeyboardAvoidingScroll that
 * uses it renders the same component type and nothing remounts. The wrapper
 * is what lets `useAnimatedRef`, `useScrollOffset` and `scrollTo` reach the
 * native ScrollView.
 */
const animatedScrollViews = new WeakMap<
	ScrollViewComponentType,
	AnimatedScrollViewType
>()

function getAnimatedScrollView(
	component: ScrollViewComponentType | undefined,
): AnimatedScrollViewType {
	if (component === undefined) {
		return Animated.ScrollView as unknown as AnimatedScrollViewType
	}

	let animated = animatedScrollViews.get(component)
	if (animated === undefined) {
		animated = Animated.createAnimatedComponent(
			component as ComponentType<ScrollViewProps>,
		) as unknown as AnimatedScrollViewType
		animatedScrollViews.set(component, animated)
	}
	return animated
}

const DEFAULT_BOTTOM_OFFSET = 16

/** A ScrollView that keeps the focused input above the keyboard. */
export const KeyboardAvoidingScroll = KeyboardAvoidingScrollImpl as <
	C extends ScrollViewComponentType | undefined = undefined,
>(
	props: KeyboardAvoidingScrollProps<C>,
) => ReactNode

function KeyboardAvoidingScrollImpl({
	bottomOffset = DEFAULT_BOTTOM_OFFSET,
	ScrollViewComponent,
	children,
	contentContainerStyle,
	style,
	scrollViewStyle,
	onLayout,
	onContentSizeChange,
	onReducerStep,
	ref,
	scrollEventThrottle = 16,
	...scrollViewProps
}: ImplementationProps): ReactNode {
	const {
		handleChildrenLayout,
		handleContentSizeChange: handleKeyboardContentSizeChange,
		handleLayout: handleKeyboardLayout,
		handleSpacerLayout,
		scrollViewAnimatedRef,
		spacerStyle,
	} = useKeyboardAvoidingScroll({
		bottomOffset,
		onReducerStep,
	})

	const [viewportHeight, setViewportHeight] = useState(0)
	const AnimatedScrollView = getAnimatedScrollView(ScrollViewComponent)

	const combinedRef = useCallback(
		(node: unknown) => {
			scrollViewAnimatedRef(node as KeyboardAvoidingScrollRef | null)
			if (typeof ref === 'function') {
				ref(node)
			} else if (ref) {
				ref.current = node
			}
		},
		[ref, scrollViewAnimatedRef],
	)

	const handleLayout = useCallback(
		(event: LayoutChangeEvent) => {
			setViewportHeight(event.nativeEvent.layout.height)
			handleKeyboardLayout(event)
			onLayout?.(event)
		},
		[handleKeyboardLayout, onLayout],
	)

	const handleContentSizeChange = useCallback(
		(width: number, height: number) => {
			handleKeyboardContentSizeChange(width, height)
			onContentSizeChange?.(width, height)
		},
		[handleKeyboardContentSizeChange, onContentSizeChange],
	)

	return (
		<View style={[styles.container, style]}>
			<AnimatedScrollView
				{...scrollViewProps}
				ref={combinedRef}
				automaticallyAdjustKeyboardInsets={false}
				scrollEventThrottle={scrollEventThrottle}
				style={[styles.scrollView, scrollViewStyle]}
				contentContainerStyle={styles.contentContainer}
				onLayout={handleLayout}
				onContentSizeChange={handleContentSizeChange}>
				{/*
				 * The children are wrapped so the spacer cannot take space from
				 * them. As siblings in the flexGrow container, a growing spacer
				 * would shrink any flex child instead of extending the scroll
				 * range. With a minimum height of the viewport, the wrapper
				 * keeps the children's layout and the spacer always lands
				 * below the viewport. The caller's contentContainerStyle goes
				 * on the wrapper so the children are laid out as before.
				 *
				 * The content is exactly this wrapper plus the spacer. The
				 * reducer relies on that to tell when the content height has
				 * caught up with the spacer, so nothing else may go here.
				 */}
				<View
					style={[
						contentContainerStyle,
						styles.childrenWrapper,
						{ minHeight: viewportHeight },
					]}
					onLayout={handleChildrenLayout}>
					{children}
				</View>
				<Animated.View style={spacerStyle} onLayout={handleSpacerLayout} />
			</AnimatedScrollView>
		</View>
	)
}

const styles = StyleSheet.create({
	container: {
		flex: 1,
		overflow: 'visible',
	},
	scrollView: {
		flex: 1,
	},
	contentContainer: {
		flexGrow: 1,
	},
	childrenWrapper: {
		flexGrow: 1,
	},
})
