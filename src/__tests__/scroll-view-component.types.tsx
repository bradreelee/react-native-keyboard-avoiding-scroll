/*
 * Type checks for `ScrollViewComponent`. This file is checked by `tsc` and
 * never run: jest only picks up `*.test.ts`.
 */
import { forwardRef, useRef } from 'react'
import { ScrollView, TextInput, type ScrollViewProps } from 'react-native'
import {
	KeyboardAvoidingScroll,
	type KeyboardAvoidingScrollRef,
} from '../index'

/** Shaped like react-native-gesture-handler's ScrollView. */
const GestureScrollView = forwardRef<
	ScrollView,
	ScrollViewProps & { simultaneousHandlers?: unknown; waitFor?: unknown }
>((props, ref) => <ScrollView {...props} ref={ref} />)

export function DefaultScrollView() {
	const ref = useRef<KeyboardAvoidingScrollRef>(null)
	return (
		<>
			<KeyboardAvoidingScroll ref={ref}>{null}</KeyboardAvoidingScroll>
			{/* @ts-expect-error a prop only the custom ScrollView has */}
			<KeyboardAvoidingScroll waitFor={null}>{null}</KeyboardAvoidingScroll>
		</>
	)
}

export function CustomScrollView() {
	const ref = useRef<ScrollView>(null)
	const inputRef = useRef<TextInput>(null)
	return (
		<>
			<KeyboardAvoidingScroll
				ScrollViewComponent={GestureScrollView}
				ref={ref}
				simultaneousHandlers={null}
				keyboardShouldPersistTaps="handled">
				{null}
			</KeyboardAvoidingScroll>
			<KeyboardAvoidingScroll
				ScrollViewComponent={GestureScrollView}
				// @ts-expect-error the ref follows the custom ScrollView
				ref={inputRef}>
				{null}
			</KeyboardAvoidingScroll>
			<KeyboardAvoidingScroll
				ScrollViewComponent={GestureScrollView}
				// @ts-expect-error still not supported with a custom ScrollView
				horizontal>
				{null}
			</KeyboardAvoidingScroll>
		</>
	)
}
