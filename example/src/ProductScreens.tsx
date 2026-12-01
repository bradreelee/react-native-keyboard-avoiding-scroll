import {
	useCallback,
	useEffect,
	useRef,
	useState,
	type ReactNode,
	type Ref,
} from 'react'
import {
	Keyboard,
	Pressable,
	StyleSheet,
	Text,
	TextInput,
	View,
	type TextInputProps,
} from 'react-native'
import { KeyboardController, KeyboardStickyView } from 'react-native-keyboard-controller'
import { KeyboardAvoidingScroll } from 'react-native-keyboard-avoiding-scroll'

/*
 * Product-style versions of QA 1, QA 5 and QA 6. The scenarios are the same
 * as in QaScreens; these screens just look like an app instead of a test
 * bench (no measurement bar, no instructions, no END OF CONTENT marker).
 *
 * Each screen draws its own header, so show it without the example's header.
 */

export type ProductScreenProps = { onBack: () => void }

const BRAND = '#2f6fed'
const TOOLBAR_HEIGHT = 44

// ---------------------------------------------------------------------------
// Shared building blocks
// ---------------------------------------------------------------------------

function useKeyboardShown() {
	const [shown, setShown] = useState(false)
	useEffect(() => {
		const show = Keyboard.addListener('keyboardWillShow', () => setShown(true))
		const hide = Keyboard.addListener('keyboardWillHide', () => setShown(false))
		return () => {
			show.remove()
			hide.remove()
		}
	}, [])
	return shown
}

function Header({
	title,
	right,
	onBack,
}: {
	title: string
	right?: ReactNode
	onBack: () => void
}) {
	return (
		<View style={styles.header}>
			<View style={styles.headerRow}>
				<Pressable hitSlop={12} onPress={onBack} style={styles.headerSide}>
					<Text style={styles.back}>‹</Text>
				</Pressable>
				<Text style={styles.headerTitle}>{title}</Text>
				<View style={[styles.headerSide, styles.headerRight]}>{right}</View>
			</View>
		</View>
	)
}

function Field({
	label,
	hint,
	inputRef,
	initialValue = '',
	onFocus,
	onBlur,
	...inputProps
}: TextInputProps & {
	label: string
	hint?: string
	inputRef?: Ref<TextInput>
	initialValue?: string
}) {
	const [value, setValue] = useState(initialValue)
	const [focused, setFocused] = useState(false)
	return (
		<View style={styles.field}>
			<Text style={styles.fieldLabel}>{label}</Text>
			<TextInput
				ref={inputRef}
				value={value}
				onChangeText={setValue}
				placeholderTextColor="#a3a8b1"
				style={[styles.input, focused && styles.inputFocused]}
				onFocus={event => {
					setFocused(true)
					onFocus?.(event)
				}}
				onBlur={event => {
					setFocused(false)
					onBlur?.(event)
				}}
				{...inputProps}
			/>
			{hint !== undefined && <Text style={styles.fieldHint}>{hint}</Text>}
		</View>
	)
}

function Card({ children }: { children: ReactNode }) {
	return <View style={styles.card}>{children}</View>
}

function SummaryRow({ label, value }: { label: string; value: string }) {
	return (
		<View style={styles.summaryRow}>
			<Text style={styles.summaryLabel}>{label}</Text>
			<Text style={styles.summaryValue}>{value}</Text>
		</View>
	)
}

function PrimaryButton({ text }: { text: string }) {
	return (
		<Pressable style={({ pressed }) => [styles.primary, pressed && styles.pressed]}>
			<Text style={styles.primaryText}>{text}</Text>
		</Pressable>
	)
}

function Avatar({ initials, color }: { initials: string; color: string }) {
	return (
		<View style={[styles.avatar, { backgroundColor: color }]}>
			<Text style={styles.avatarText}>{initials}</Text>
		</View>
	)
}

// ---------------------------------------------------------------------------
// QA 1: reopen the keyboard on the same field
// ---------------------------------------------------------------------------

export function ProductReopenKeyboardScreen({ onBack }: ProductScreenProps) {
	const keyboardShown = useKeyboardShown()

	const handleDone = useCallback(() => {
		void KeyboardController.dismiss({ keepFocus: true })
	}, [])

	return (
		<View style={styles.root}>
			<Header
				title="Send money"
				onBack={onBack}
				right={
					keyboardShown ? (
						<Pressable hitSlop={12} onPress={handleDone}>
							<Text style={styles.headerAction}>Done</Text>
						</Pressable>
					) : null
				}
			/>
			<KeyboardAvoidingScroll
				bottomOffset={24}
				contentContainerStyle={[styles.content, styles.contentBottom]}>
				<Card>
					<View style={styles.recipient}>
						<Avatar initials="JL" color="#7c5cdb" />
						<View style={styles.recipientText}>
							<Text style={styles.recipientName}>Jamie Lee</Text>
							<Text style={styles.muted}>Harbor Bank · 012-345-678901</Text>
						</View>
						<Text style={styles.link}>Change</Text>
					</View>
				</Card>

				<Card>
					<Text style={styles.muted}>Amount</Text>
					<Text style={styles.amount}>$1,250.00</Text>
					<View style={styles.chips}>
						{['+$10', '+$50', '+$100', 'Max'].map(chip => (
							<View key={chip} style={styles.chip}>
								<Text style={styles.chipText}>{chip}</Text>
							</View>
						))}
					</View>
					<Text style={[styles.muted, styles.small]}>Available $8,432.19</Text>
				</Card>

				<Card>
					<SummaryRow label="From" value="Everyday Checking ··4821" />
					<SummaryRow label="Fee" value="Free" />
					<SummaryRow label="Arrives" value="Today, within minutes" />
					<SummaryRow label="Repeat" value="Never" />
				</Card>

				<Card>
					<Text style={styles.sectionTitle}>Recent recipients</Text>
					{[
						['MK', '#3b9b6d', 'Mina Kim', 'Mar 12 · $40.00'],
						['DP', '#d9822b', 'Daniel Park', 'Mar 3 · $215.50'],
						['SC', '#2f6fed', 'Sofia Chen', 'Feb 26 · $1,000.00'],
					].map(([initials, color, name, detail]) => (
						<View key={name} style={styles.listRow}>
							<Avatar initials={initials} color={color} />
							<View style={styles.recipientText}>
								<Text style={styles.listTitle}>{name}</Text>
								<Text style={styles.muted}>{detail}</Text>
							</View>
						</View>
					))}
				</Card>

				<Field
					label="Message to recipient"
					placeholder="e.g. Rent for April"
					hint="Shown on their statement. Up to 20 characters."
				/>

				<PrimaryButton text="Continue" />
			</KeyboardAvoidingScroll>
		</View>
	)
}

// ---------------------------------------------------------------------------
// QA 5: the focused field grows and shrinks
// ---------------------------------------------------------------------------

export function ProductGrowingFieldScreen({ onBack }: ProductScreenProps) {
	const keyboardShown = useKeyboardShown()
	const [topic, setTopic] = useState('Payment')

	return (
		<View style={styles.root}>
			<Header
				title="Contact support"
				onBack={onBack}
				right={
					keyboardShown ? (
						<Pressable hitSlop={12} onPress={() => Keyboard.dismiss()}>
							<Text style={styles.headerAction}>Done</Text>
						</Pressable>
					) : null
				}
			/>
			<KeyboardAvoidingScroll
				bottomOffset={24}
				contentContainerStyle={[styles.content, styles.contentBottom]}>
				<Text style={styles.lead}>
					Tell us what happened and we will get back to you within one business day.
				</Text>

				<View style={styles.field}>
					<Text style={styles.fieldLabel}>Topic</Text>
					<View style={styles.chips}>
						{['Payment', 'Card', 'Account', 'Other'].map(option => (
							<Pressable
								key={option}
								onPress={() => setTopic(option)}
								style={[styles.chip, option === topic && styles.chipSelected]}>
								<Text style={[styles.chipText, option === topic && styles.chipTextSelected]}>
									{option}
								</Text>
							</Pressable>
						))}
					</View>
				</View>

				<Card>
					<Text style={styles.sectionTitle}>Related transaction</Text>
					<View style={styles.listRow}>
						<Avatar initials="NM" color="#3b9b6d" />
						<View style={styles.recipientText}>
							<Text style={styles.listTitle}>Northside Market</Text>
							<Text style={styles.muted}>Mar 14 · Card ··4821</Text>
						</View>
						<Text style={styles.listTitle}>-$86.40</Text>
					</View>
				</Card>

				<Field label="Subject" placeholder="Short summary" initialValue="Charged twice for one purchase" />

				<Card>
					<SummaryRow label="Reference" value="TX-20260314-8841" />
					<SummaryRow label="Status" value="Posted" />
					<SummaryRow label="Reply by" value="Email" />
				</Card>

				<Field
					label="Describe the issue"
					placeholder="What happened? Include anything that helps us look into it."
					initialValue="I paid once at Northside Market, but the charge shows up twice."
					multiline
					textAlignVertical="top"
					hint="Please don't include your full card number."
				/>

				<PrimaryButton text="Send" />
			</KeyboardAvoidingScroll>
		</View>
	)
}

// ---------------------------------------------------------------------------
// QA 6: many fields with previous / next above the keyboard
// ---------------------------------------------------------------------------

const ADDRESS_FIELDS: { label: string; placeholder: string; props?: TextInputProps }[] = [
	{ label: 'Full name', placeholder: 'Alex Morgan', props: { textContentType: 'name' } },
	{ label: 'Phone', placeholder: '(555) 010-2048', props: { keyboardType: 'phone-pad' } },
	{ label: 'Email', placeholder: 'alex@example.com', props: { autoCapitalize: 'none' } },
	{ label: 'Company (optional)', placeholder: 'Company name' },
	{ label: 'Address line 1', placeholder: 'Street address' },
	{ label: 'Address line 2', placeholder: 'Apt, suite, unit' },
	{ label: 'City', placeholder: 'City' },
	{ label: 'State', placeholder: 'State' },
	{ label: 'ZIP code', placeholder: '94107', props: { keyboardType: 'number-pad' } },
	{ label: 'Country', placeholder: 'United States' },
	{ label: 'Delivery notes', placeholder: 'Gate code, where to leave it' },
	{ label: 'Gift message (optional)', placeholder: 'Add a short note' },
]

export function ProductManyFieldsScreen({ onBack }: ProductScreenProps) {
	const fieldRefs = useRef<(TextInput | null)[]>([])
	const [focusedIndex, setFocusedIndex] = useState<number | null>(null)
	const keyboardShown = useKeyboardShown()
	const last = ADDRESS_FIELDS.length - 1

	const focusAt = useCallback((index: number) => {
		fieldRefs.current[index]?.focus()
	}, [])

	return (
		<View style={styles.root}>
			<Header title="Shipping address" onBack={onBack} />
			<KeyboardAvoidingScroll
				bottomOffset={TOOLBAR_HEIGHT + 16}
				contentContainerStyle={[styles.content, styles.contentBottom]}>
				<View style={styles.steps}>
					{['Cart', 'Address', 'Payment'].map((step, index) => (
						<View key={step} style={styles.step}>
							<View style={[styles.stepDot, index <= 1 && styles.stepDotActive]} />
							<Text style={[styles.stepText, index === 1 && styles.stepTextActive]}>{step}</Text>
						</View>
					))}
				</View>
				{ADDRESS_FIELDS.map((field, index) => (
					<Field
						key={field.label}
						label={field.label}
						placeholder={field.placeholder}
						inputRef={node => {
							fieldRefs.current[index] = node
						}}
						onFocus={() => setFocusedIndex(index)}
						// Number pads get an extra RN accessory bar when a return key
						// type is set; the toolbar above the keyboard covers them.
						returnKeyType={
							field.props?.keyboardType !== undefined
								? undefined
								: index === last
									? 'done'
									: 'next'
						}
						submitBehavior={index === last ? 'blurAndSubmit' : 'submit'}
						onSubmitEditing={() => {
							if (index < last) focusAt(index + 1)
						}}
						{...field.props}
					/>
				))}
				<PrimaryButton text="Continue to payment" />
			</KeyboardAvoidingScroll>

			{keyboardShown && (
				<KeyboardStickyView style={styles.toolbarWrap}>
					<View style={styles.toolbar}>
						<Pressable
							hitSlop={8}
							disabled={focusedIndex === null || focusedIndex === 0}
							onPress={() => focusedIndex !== null && focusAt(focusedIndex - 1)}
							style={styles.toolbarButton}>
							<Text style={[styles.toolbarArrow, (focusedIndex === null || focusedIndex === 0) && styles.toolbarDisabled]}>
								⌃
							</Text>
						</Pressable>
						<Pressable
							hitSlop={8}
							disabled={focusedIndex === null || focusedIndex === last}
							onPress={() => focusedIndex !== null && focusAt(focusedIndex + 1)}
							style={styles.toolbarButton}>
							<Text
								style={[
									styles.toolbarArrow,
									styles.toolbarArrowDown,
									(focusedIndex === null || focusedIndex === last) && styles.toolbarDisabled,
								]}>
								⌃
							</Text>
						</Pressable>
						<View style={styles.grow} />
						<Pressable hitSlop={8} onPress={() => Keyboard.dismiss()}>
							<Text style={styles.headerAction}>Done</Text>
						</Pressable>
					</View>
				</KeyboardStickyView>
			)}
		</View>
	)
}

const styles = StyleSheet.create({
	root: { flex: 1, backgroundColor: '#f5f6f8' },
	grow: { flex: 1 },
	pressed: { opacity: 0.7 },
	header: { backgroundColor: '#f5f6f8' },
	headerRow: { height: 52, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12 },
	headerSide: { width: 64, justifyContent: 'center' },
	headerRight: { alignItems: 'flex-end' },
	back: { fontSize: 34, lineHeight: 36, color: '#1b1f24', marginTop: -4 },
	headerTitle: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '600', color: '#1b1f24' },
	headerAction: { fontSize: 16, fontWeight: '600', color: BRAND },
	content: { paddingHorizontal: 20, paddingTop: 8, gap: 16 },
	contentBottom: { paddingBottom: 24 },
	lead: { fontSize: 15, lineHeight: 21, color: '#5b616b' },
	card: { backgroundColor: '#fff', borderRadius: 16, padding: 16, gap: 10 },
	recipient: { flexDirection: 'row', alignItems: 'center', gap: 12 },
	recipientText: { flex: 1, gap: 2 },
	recipientName: { fontSize: 16, fontWeight: '600', color: '#1b1f24' },
	link: { fontSize: 14, fontWeight: '600', color: BRAND },
	avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
	avatarText: { color: '#fff', fontWeight: '700', fontSize: 14 },
	muted: { fontSize: 13, color: '#7a808a' },
	small: { fontSize: 12 },
	amount: { fontSize: 34, fontWeight: '700', color: '#1b1f24', letterSpacing: -0.5 },
	chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
	chip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, backgroundColor: '#eef0f4' },
	chipSelected: { backgroundColor: BRAND },
	chipText: { fontSize: 13, fontWeight: '600', color: '#3a404a' },
	chipTextSelected: { color: '#fff' },
	summaryRow: { flexDirection: 'row', justifyContent: 'space-between' },
	summaryLabel: { fontSize: 14, color: '#7a808a' },
	summaryValue: { fontSize: 14, fontWeight: '500', color: '#1b1f24' },
	sectionTitle: { fontSize: 15, fontWeight: '600', color: '#1b1f24' },
	listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 2 },
	listTitle: { fontSize: 15, fontWeight: '500', color: '#1b1f24' },
	field: { gap: 6 },
	fieldLabel: { fontSize: 13, fontWeight: '600', color: '#3a404a' },
	fieldHint: { fontSize: 12, color: '#8a909a' },
	input: {
		minHeight: 50,
		borderWidth: 1,
		borderColor: '#dfe2e7',
		borderRadius: 12,
		backgroundColor: '#fff',
		paddingHorizontal: 14,
		paddingTop: 14,
		paddingBottom: 14,
		fontSize: 16,
		color: '#1b1f24',
	},
	inputFocused: { borderColor: BRAND, borderWidth: 1.5 },
	primary: { height: 54, borderRadius: 14, backgroundColor: BRAND, alignItems: 'center', justifyContent: 'center', marginTop: 8 },
	primaryText: { color: '#fff', fontSize: 16, fontWeight: '700' },
	steps: { flexDirection: 'row', gap: 20, paddingVertical: 4 },
	step: { flexDirection: 'row', alignItems: 'center', gap: 6 },
	stepDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#cfd3da' },
	stepDotActive: { backgroundColor: BRAND },
	stepText: { fontSize: 13, color: '#8a909a' },
	stepTextActive: { color: '#1b1f24', fontWeight: '600' },
	toolbarWrap: { position: 'absolute', left: 0, right: 0, bottom: 0 },
	toolbar: {
		height: TOOLBAR_HEIGHT,
		flexDirection: 'row',
		alignItems: 'center',
		paddingHorizontal: 12,
		gap: 8,
		backgroundColor: '#f1f2f5',
		borderTopWidth: StyleSheet.hairlineWidth,
		borderColor: '#c9ccd2',
	},
	toolbarButton: { width: 40, height: TOOLBAR_HEIGHT, alignItems: 'center', justifyContent: 'center' },
	toolbarArrow: { fontSize: 22, color: BRAND, fontWeight: '600' },
	toolbarArrowDown: { transform: [{ rotate: '180deg' }] },
	toolbarDisabled: { color: '#b8bcc4' },
})
