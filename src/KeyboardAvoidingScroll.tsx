import { useCallback, useState, type ReactNode } from 'react'
import {
	StyleSheet,
	View,
	type LayoutChangeEvent,
	type StyleProp,
	type ViewStyle,
} from 'react-native'
import Animated from 'react-native-reanimated'
import { useKeyboardAvoidingScroll } from './use-keyboard-avoiding-scroll'

export type KeyboardAvoidingScrollProps = {
	/** Distance in points to keep between the focused input and the keyboard top. */
	bottomOffset?: number
	children: ReactNode
	/** Applied to the view that wraps `children`, so they lay out as in a plain ScrollView. */
	contentContainerStyle?: StyleProp<ViewStyle>
	/** Style of the outer view that holds the ScrollView. */
	style?: StyleProp<ViewStyle>
	onLayout?: (event: LayoutChangeEvent) => void
	onContentSizeChange?: (width: number, height: number) => void
}

const DEFAULT_BOTTOM_OFFSET = 16

/**
 * A ScrollView that keeps the focused input above the keyboard.
 *
 * `stickyHeaderIndices` is left out on purpose. Sticky header indices count
 * the content container's direct children, but here the children are wrapped
 * in one view, so every index would point at the wrong view.
 */
export function KeyboardAvoidingScroll({
	bottomOffset = DEFAULT_BOTTOM_OFFSET,
	children,
	contentContainerStyle,
	style,
	onLayout,
	onContentSizeChange,
}: KeyboardAvoidingScrollProps) {
	const {
		handleChildrenLayout,
		handleContentSizeChange: handleKeyboardContentSizeChange,
		handleLayout: handleKeyboardLayout,
		handleSpacerLayout,
		scrollViewAnimatedRef,
		spacerStyle,
	} = useKeyboardAvoidingScroll({
		bottomOffset,
	})

	const [viewportHeight, setViewportHeight] = useState(0)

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
			<Animated.ScrollView
				ref={scrollViewAnimatedRef}
				automaticallyAdjustKeyboardInsets={false}
				scrollEventThrottle={16}
				style={styles.scrollView}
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
			</Animated.ScrollView>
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
