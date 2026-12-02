import {
	useCallback,
	useRef,
	useState,
	type ReactNode,
	type Ref,
} from 'react'
import {
	Platform,
	Pressable,
	Share,
	StyleSheet,
	Text,
	TextInput,
	View,
	type LayoutChangeEvent,
	type StyleProp,
	type TextInputProps,
	type ViewStyle,
} from 'react-native'
import { KeyboardController } from 'react-native-keyboard-controller'
import {
	KeyboardAvoidingScroll,
	createKeyboardAvoidingRecording,
	type KeyboardAvoidingStep,
} from 'react-native-keyboard-avoiding-scroll'

/*
 * Manual QA screens. Each screen lists its steps at the top, with what PASS
 * and FAIL look like. The bar above the scroll view shows the sizes the
 * scroll view reports, so you can see the keyboard spacer grow and shrink.
 */

const BOTTOM_OFFSET = 24
const FOCUS_SWITCH_DELAYS_MS = [0, 40, 80, 150, 400]
const DEFAULT_FOCUS_SWITCH_DELAY_MS = 80
const LONG_FILLER_HEIGHT = 640
const SHORT_FILLER_HEIGHT = 160
const ROWS_PER_ADD = 10
const ROW_HEIGHT = 48
const MANY_FIELDS_COUNT = 20

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

/**
 * Sizes reported through the scroll view's own `onLayout` and
 * `onContentSizeChange`. They prove the callbacks are forwarded, and the
 * content height includes the keyboard spacer, so the range shows how far
 * the view can scroll right now.
 */
function useScrollMeasurements() {
	const [viewportHeight, setViewportHeight] = useState(0)
	const [contentHeight, setContentHeight] = useState(0)
	const [layoutCount, setLayoutCount] = useState(0)
	const [contentSizeCount, setContentSizeCount] = useState(0)

	const handleLayout = useCallback((event: LayoutChangeEvent) => {
		setViewportHeight(event.nativeEvent.layout.height)
		setLayoutCount(count => count + 1)
	}, [])

	const handleContentSizeChange = useCallback(
		(_width: number, height: number) => {
			setContentHeight(height)
			setContentSizeCount(count => count + 1)
		},
		[],
	)

	const scrollRange = Math.max(0, contentHeight - viewportHeight)
	const summary =
		`viewport ${Math.round(viewportHeight)} · content ${Math.round(contentHeight)} · range ${Math.round(scrollRange)}\n` +
		`onLayout ×${layoutCount} · onContentSizeChange ×${contentSizeCount}`

	return { handleLayout, handleContentSizeChange, summary }
}

/**
 * Records the reducer steps of one screen. "Record" starts a new recording
 * and "Stop" ends it; "Share" sends the JSON through the system share sheet
 * (AirDrop, Messages, Notes...), ready to save under
 * src/__tests__/recordings and replay in a test.
 */
function useStepRecorder(screen: string) {
	const stepsRef = useRef<KeyboardAvoidingStep[]>([])
	const [isRecording, setIsRecording] = useState(false)
	const [recordedCount, setRecordedCount] = useState(0)

	const handleStep = useCallback((step: KeyboardAvoidingStep) => {
		stepsRef.current.push(step)
	}, [])

	const handleToggle = useCallback(() => {
		if (isRecording) {
			setRecordedCount(stepsRef.current.length)
			setIsRecording(false)
			return
		}
		stepsRef.current = []
		setRecordedCount(0)
		setIsRecording(true)
	}, [isRecording])

	const handleShare = useCallback(() => {
		const recording = createKeyboardAvoidingRecording(stepsRef.current, {
			platform: Platform.OS,
			note: screen,
		})
		if (recording !== null) {
			void Share.share({ message: JSON.stringify(recording) })
		}
	}, [screen])

	const buttons = (
		<>
			<BarButton
				text={isRecording ? '● Stop' : 'Record'}
				selected={isRecording}
				onPress={handleToggle}
			/>
			{!isRecording && recordedCount > 0 && (
				<BarButton text={`Share (${recordedCount})`} onPress={handleShare} />
			)}
		</>
	)

	return {
		onReducerStep: isRecording ? handleStep : undefined,
		buttons,
	}
}

function BarButton({
	text,
	onPress,
	selected = false,
}: {
	text: string
	onPress: () => void
	selected?: boolean
}) {
	return (
		<Pressable
			onPress={onPress}
			style={({ pressed }) => [
				styles.button,
				selected && styles.buttonSelected,
				pressed && styles.buttonPressed,
			]}>
			<Text style={[styles.buttonText, selected && styles.buttonTextSelected]}>
				{text}
			</Text>
		</Pressable>
	)
}

function MeasurementBar({
	summary,
	children,
}: {
	summary: string
	children?: ReactNode
}) {
	return (
		<View style={styles.bar}>
			<Text style={styles.barText}>{summary}</Text>
			{children !== undefined && (
				<View style={styles.barActions}>{children}</View>
			)}
		</View>
	)
}

function Instructions({ title, steps }: { title: string; steps: string[] }) {
	return (
		<View style={styles.instructions}>
			<Text style={styles.instructionsTitle}>{title}</Text>
			<Text style={styles.instructionsSteps}>
				{steps.map((step, index) => `${index + 1}. ${step}`).join('\n')}
			</Text>
		</View>
	)
}

function DemoField({
	label,
	inputRef,
	...inputProps
}: TextInputProps & { label: string; inputRef?: Ref<TextInput> }) {
	const [value, setValue] = useState('')

	return (
		<View style={styles.field}>
			<Text style={styles.fieldLabel}>{label}</Text>
			<TextInput
				ref={inputRef}
				value={value}
				onChangeText={setValue}
				placeholder={label}
				style={styles.input}
				{...inputProps}
			/>
		</View>
	)
}

function Filler({ height, label }: { height?: number; label: string }) {
	return (
		<View
			style={[styles.filler, height === undefined ? styles.grow : { height }]}>
			<Text style={styles.fillerText}>{label}</Text>
		</View>
	)
}

/** Everything below this marker is the keyboard spacer. */
function EndOfContent() {
	return (
		<View style={styles.endMarker}>
			<Text style={styles.endMarkerText}>
				{'END OF CONTENT (blank space below = spacer)'}
			</Text>
		</View>
	)
}

// ---------------------------------------------------------------------------
// Scenarios
// ---------------------------------------------------------------------------

/** The keyboard closes and reopens on the same field. */
export function ReopenKeyboardScreen() {
	const { handleLayout, handleContentSizeChange, summary } =
		useScrollMeasurements()
	const recorder = useStepRecorder('reopen-keyboard')

	const handleDismissKeepingFocus = useCallback(() => {
		void KeyboardController.dismiss({ keepFocus: true })
	}, [])

	return (
		<View style={styles.root}>
			<MeasurementBar summary={summary}>
				{recorder.buttons}
				<BarButton
					text="Hide keyboard, keep focus"
					onPress={handleDismissKeepingFocus}
				/>
			</MeasurementBar>
			<KeyboardAvoidingScroll
				bottomOffset={BOTTOM_OFFSET}
				contentContainerStyle={styles.content}
				onLayout={handleLayout}
				onContentSizeChange={handleContentSizeChange}
				onReducerStep={recorder.onReducerStep}>
				<Instructions
					title="Reopen the keyboard on the same field"
					steps={[
						'Scroll down and tap "Bottom field". PASS: it scrolls to sit just above the keyboard.',
						'Hide the keyboard while keeping focus: Android back button, or "Hide keyboard, keep focus" above.',
						'Scroll so "Bottom field" is near the screen bottom again, then tap it. PASS: the keyboard reopens and the field scrolls above it again. FAIL: the keyboard covers the field.',
						'With the keyboard hidden, tap "No-keyboard field" (it never opens a keyboard). PASS: nothing scrolls and no blank space appears below END OF CONTENT.',
					]}
				/>
				<Filler height={LONG_FILLER_HEIGHT} label="filler" />
				<DemoField label="No-keyboard field" showSoftInputOnFocus={false} />
				<DemoField label="Bottom field" />
				<EndOfContent />
			</KeyboardAvoidingScroll>
		</View>
	)
}

/** Content shorter than the screen needs a spacer to scroll at all. */
export function ShortContentScreen() {
	const { handleLayout, handleContentSizeChange, summary } =
		useScrollMeasurements()
	const recorder = useStepRecorder('short-content')
	const [pushFieldsToBottom, setPushFieldsToBottom] = useState(true)

	return (
		<View style={styles.root}>
			<MeasurementBar summary={summary}>
				{recorder.buttons}
				<BarButton
					text={`pushFieldsToBottom: ${pushFieldsToBottom ? 'on' : 'off'}`}
					selected={pushFieldsToBottom}
					onPress={() => setPushFieldsToBottom(on => !on)}
				/>
			</MeasurementBar>
			<KeyboardAvoidingScroll
				bottomOffset={BOTTOM_OFFSET}
				contentContainerStyle={styles.content}
				onLayout={handleLayout}
				onContentSizeChange={handleContentSizeChange}
				onReducerStep={recorder.onReducerStep}>
				<Instructions
					title="Short content needs a spacer"
					steps={[
						'Toggle "pushFieldsToBottom" above to test both layouts. When on, a flex: 1 filler pushes the fields to the bottom.',
						'Tap "Second field". PASS: it scrolls to sit just above the keyboard, and the filler keeps its size. FAIL: the filler shrinks and the fields jump up before or without scrolling.',
						'Now drag the content upwards as far as it goes. PASS: it moves only a few px. FAIL: it keeps moving and a large blank area opens below END OF CONTENT (the spacer grew too much).',
						'Close the keyboard. PASS: the view comes down with the keyboard, the filler keeps its size, and "range" returns to its value before step 2.',
					]}
				/>
				{pushFieldsToBottom ? (
					<Filler label="filler (flex: 1)" />
				) : (
					<Filler height={SHORT_FILLER_HEIGHT} label="filler" />
				)}
				<DemoField label="First field" />
				<DemoField label="Second field" />
				<EndOfContent />
			</KeyboardAvoidingScroll>
		</View>
	)
}

/** onLayout and onContentSizeChange still reach the caller. */
export function ForwardedCallbacksScreen() {
	const { handleLayout, handleContentSizeChange, summary } =
		useScrollMeasurements()
	const recorder = useStepRecorder('forwarded-callbacks')
	const [rowCount, setRowCount] = useState(0)

	return (
		<View style={styles.root}>
			<MeasurementBar summary={summary}>
				{recorder.buttons}
				<BarButton
					text={`Add ${ROWS_PER_ADD} rows`}
					onPress={() => setRowCount(count => count + ROWS_PER_ADD)}
				/>
				<BarButton text="Reset" onPress={() => setRowCount(0)} />
			</MeasurementBar>
			<KeyboardAvoidingScroll
				bottomOffset={BOTTOM_OFFSET}
				contentContainerStyle={styles.content}
				onLayout={handleLayout}
				onContentSizeChange={handleContentSizeChange}
				onReducerStep={recorder.onReducerStep}>
				<Instructions
					title="onLayout and onContentSizeChange"
					steps={[
						'PASS: the bar above shows non-zero sizes and both counters are at least 1. FAIL: they stay at 0 (the callbacks were dropped).',
						'With no rows, drag the content. PASS: it does not scroll, because the content fits.',
						'Press "Add rows" until "content" exceeds "viewport", then drag. PASS: it scrolls. FAIL: it never scrolls.',
						'Tap "Field" below the rows. PASS: it scrolls to sit just above the keyboard.',
					]}
				/>
				{Array.from({ length: rowCount }, (_, index) => (
					<View key={index} style={styles.row}>
						<Text style={styles.fieldLabel}>{`row ${index + 1}`}</Text>
					</View>
				))}
				<DemoField label="Field" />
				<EndOfContent />
			</KeyboardAvoidingScroll>
		</View>
	)
}

/** Focus moving to another field, during and after the keyboard opening. */
export function FocusMoveScreen() {
	const { handleLayout, handleContentSizeChange, summary } =
		useScrollMeasurements()
	const recorder = useStepRecorder('focus-move')
	const topFieldRef = useRef<TextInput>(null)
	const bottomFieldRef = useRef<TextInput>(null)
	const [focusSwitchDelayMs, setFocusSwitchDelayMs] = useState(
		DEFAULT_FOCUS_SWITCH_DELAY_MS,
	)

	const handleFocusTopThenBottom = useCallback(() => {
		topFieldRef.current?.focus()
		setTimeout(() => {
			bottomFieldRef.current?.focus()
		}, focusSwitchDelayMs)
	}, [focusSwitchDelayMs])

	const handleSubmitTopField = useCallback(() => {
		bottomFieldRef.current?.focus()
	}, [])

	return (
		<View style={styles.root}>
			<MeasurementBar summary={summary}>
				{recorder.buttons}
				<BarButton
					text={`Top → Bottom after ${focusSwitchDelayMs}ms`}
					onPress={handleFocusTopThenBottom}
				/>
				{FOCUS_SWITCH_DELAYS_MS.map(delay => (
					<BarButton
						key={delay}
						text={`${delay}`}
						selected={delay === focusSwitchDelayMs}
						onPress={() => setFocusSwitchDelayMs(delay)}
					/>
				))}
			</MeasurementBar>
			<KeyboardAvoidingScroll
				bottomOffset={BOTTOM_OFFSET}
				contentContainerStyle={styles.content}
				onLayout={handleLayout}
				onContentSizeChange={handleContentSizeChange}
				onReducerStep={recorder.onReducerStep}>
				<Instructions
					title="Focus moves to another field"
					steps={[
						'With the keyboard closed and the view scrolled to the top, press the "Top → Bottom" button above. The top field focuses, the keyboard starts opening, and focus moves to "Bottom field" during the animation.',
						'PASS: "Bottom field" ends just above the keyboard, and nothing moves again once the keyboard has settled. FAIL: a second jump after settling, or the field stays covered.',
						'Repeat with the other delays above (0, 40, 80, 150, 400 ms).',
						'Scroll to the top, tap "Top field", then press the return key ("next"). PASS: the view scrolls once, animated, to put "Bottom field" above the keyboard.',
					]}
				/>
				<DemoField
					label="Top field"
					inputRef={topFieldRef}
					returnKeyType="next"
					submitBehavior="submit"
					onSubmitEditing={handleSubmitTopField}
				/>
				<Filler height={LONG_FILLER_HEIGHT} label="filler" />
				<DemoField label="Bottom field" inputRef={bottomFieldRef} />
				<EndOfContent />
			</KeyboardAvoidingScroll>
		</View>
	)
}

/** The focused field or the keyboard grows while the keyboard is open. */
export function GrowingFieldScreen() {
	const { handleLayout, handleContentSizeChange, summary } =
		useScrollMeasurements()
	const recorder = useStepRecorder('growing-field')

	return (
		<View style={styles.root}>
			<MeasurementBar summary={summary}>{recorder.buttons}</MeasurementBar>
			<KeyboardAvoidingScroll
				bottomOffset={BOTTOM_OFFSET}
				contentContainerStyle={styles.content}
				onLayout={handleLayout}
				onContentSizeChange={handleContentSizeChange}
				onReducerStep={recorder.onReducerStep}>
				<Instructions
					title="The field or the keyboard grows"
					steps={[
						'Tap "Multiline field". PASS: it scrolls to sit just above the keyboard.',
						'Type and press return to add several lines. PASS: after each new line the field bottom stays above the keyboard.',
						'Switch to a taller keyboard (iOS: emoji keyboard; Android: a keyboard with a suggestion bar). PASS: the field scrolls up, animated, and stays visible.',
						'Switch back to the shorter keyboard. PASS: nothing jumps; the field stays where it is.',
					]}
				/>
				<Filler height={LONG_FILLER_HEIGHT} label="filler" />
				<DemoField label="Multiline field" multiline />
				<EndOfContent />
			</KeyboardAvoidingScroll>
		</View>
	)
}

/**
 * Many focusable fields, and a fixed bar above the scroll view that moves
 * the focus to the previous or next field.
 */
export function ManyFieldsScreen() {
	const { handleLayout, handleContentSizeChange, summary } =
		useScrollMeasurements()
	const recorder = useStepRecorder('many-fields')
	const fieldRefs = useRef<(TextInput | null)[]>([])
	const [focusedIndex, setFocusedIndex] = useState<number | null>(null)

	const handleFocusPrevious = useCallback(() => {
		const targetIndex =
			focusedIndex === null
				? MANY_FIELDS_COUNT - 1
				: Math.max(0, focusedIndex - 1)
		fieldRefs.current[targetIndex]?.focus()
	}, [focusedIndex])

	const handleFocusNext = useCallback(() => {
		const targetIndex =
			focusedIndex === null
				? 0
				: Math.min(MANY_FIELDS_COUNT - 1, focusedIndex + 1)
		fieldRefs.current[targetIndex]?.focus()
	}, [focusedIndex])

	const focusSummary =
		focusedIndex === null
			? 'focused: none'
			: `focused: Field ${focusedIndex + 1} / ${MANY_FIELDS_COUNT}`

	return (
		<View style={styles.root}>
			<MeasurementBar summary={`${summary}\n${focusSummary}`}>
				{recorder.buttons}
				<BarButton text="↑ Previous field" onPress={handleFocusPrevious} />
				<BarButton text="↓ Next field" onPress={handleFocusNext} />
			</MeasurementBar>
			<KeyboardAvoidingScroll
				bottomOffset={BOTTOM_OFFSET}
				contentContainerStyle={styles.content}
				onLayout={handleLayout}
				onContentSizeChange={handleContentSizeChange}
				onReducerStep={recorder.onReducerStep}>
				<Instructions
					title={`${MANY_FIELDS_COUNT} fields and focus buttons`}
					steps={[
						'Tap "Field 1", then press "↓ Next field" repeatedly. PASS: each field ends just above the keyboard, and the view scrolls once per press.',
						'Press "↑ Previous field" repeatedly back up to "Field 1". PASS: the view scrolls up so each field stays visible above the keyboard.',
						'Press the buttons quickly several times in a row. PASS: the view ends at the last focused field. FAIL: it stops at an earlier field or jumps back.',
						'Tap "Field 20" and press "↓ Next field". PASS: nothing moves, because focus stays on the last field.',
						'Hide the keyboard (swipe or back button), then press "↓ Next field". PASS: the keyboard opens and the field scrolls above it.',
					]}
				/>
				{Array.from({ length: MANY_FIELDS_COUNT }, (_, index) => (
					<DemoField
						key={index}
						label={`Field ${index + 1}`}
						inputRef={node => {
							fieldRefs.current[index] = node
						}}
						onFocus={() => setFocusedIndex(index)}
					/>
				))}
				<EndOfContent />
			</KeyboardAvoidingScroll>
		</View>
	)
}

const styles = StyleSheet.create({
	root: {
		flex: 1,
		backgroundColor: '#fff',
	},
	bar: {
		paddingHorizontal: 16,
		paddingVertical: 8,
		gap: 8,
		backgroundColor: '#f2f2f2',
	},
	barText: {
		fontSize: 12,
		color: '#222',
		fontVariant: ['tabular-nums'],
	},
	barActions: {
		flexDirection: 'row',
		flexWrap: 'wrap',
		gap: 8,
	},
	button: {
		paddingHorizontal: 10,
		paddingVertical: 6,
		borderRadius: 6,
		backgroundColor: '#222',
	},
	buttonSelected: {
		backgroundColor: '#2f6fed',
	},
	buttonPressed: {
		opacity: 0.6,
	},
	buttonText: {
		fontSize: 12,
		fontWeight: '600',
		color: '#fff',
	},
	buttonTextSelected: {
		color: '#fff',
	},
	content: {
		paddingHorizontal: 16,
		paddingTop: 16,
		gap: 16,
	},
	instructions: {
		gap: 8,
	},
	instructionsTitle: {
		fontSize: 14,
		fontWeight: '700',
		color: '#222',
	},
	instructionsSteps: {
		fontSize: 13,
		color: '#666',
	},
	field: {
		gap: 4,
	},
	fieldLabel: {
		fontSize: 13,
		color: '#666',
	},
	input: {
		minHeight: ROW_HEIGHT,
		borderWidth: 1,
		borderColor: '#ccc',
		borderRadius: 8,
		paddingHorizontal: 12,
		paddingVertical: 12,
		fontSize: 16,
		color: '#222',
	},
	filler: {
		alignItems: 'center',
		justifyContent: 'center',
		borderRadius: 8,
		backgroundColor: '#f7f7f7',
	},
	fillerText: {
		fontSize: 12,
		color: '#888',
	},
	grow: {
		flexGrow: 1,
	},
	row: {
		height: ROW_HEIGHT,
		justifyContent: 'center',
		paddingHorizontal: 12,
		borderRadius: 8,
		backgroundColor: '#f7f7f7',
	},
	endMarker: {
		paddingVertical: 8,
		alignItems: 'center',
		borderRadius: 8,
		backgroundColor: '#222',
	},
	endMarkerText: {
		fontSize: 12,
		fontWeight: '700',
		color: '#fff',
	},
})
