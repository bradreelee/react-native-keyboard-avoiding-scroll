import { useState, type ComponentType } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context'
import { BasicScreen } from './BasicScreen'
import {
	ProductGrowingFieldScreen,
	ProductManyFieldsScreen,
	ProductReopenKeyboardScreen,
	type ProductScreenProps,
} from './ProductScreens'
import {
	FocusMoveScreen,
	ForwardedCallbacksScreen,
	GrowingFieldScreen,
	ManyFieldsScreen,
	ReopenKeyboardScreen,
	ShortContentScreen,
} from './QaScreens'

type Screen =
	| { title: string; component: ComponentType; ownHeader?: false }
	| {
			title: string
			component: ComponentType<ProductScreenProps>
			ownHeader: true
	  }

const SCREENS: Screen[] = [
	{ title: 'Basic form', component: BasicScreen },
	{ title: 'Demo: send money', component: ProductReopenKeyboardScreen, ownHeader: true },
	{ title: 'Demo: contact support', component: ProductGrowingFieldScreen, ownHeader: true },
	{ title: 'Demo: shipping address', component: ProductManyFieldsScreen, ownHeader: true },
	{ title: 'QA 1. Reopen the keyboard', component: ReopenKeyboardScreen },
	{ title: 'QA 2. Short content', component: ShortContentScreen },
	{ title: 'QA 3. Forwarded callbacks', component: ForwardedCallbacksScreen },
	{ title: 'QA 4. Focus move', component: FocusMoveScreen },
	{ title: 'QA 5. Growing field or keyboard', component: GrowingFieldScreen },
	{ title: 'QA 6. Many fields', component: ManyFieldsScreen },
]

/**
 * A screen list without a navigation library. The "Demo" screens draw their
 * own header; the others get a plain one with a back button.
 */
export function App() {
	const [screen, setScreen] = useState<Screen | null>(null)
	const goBack = () => setScreen(null)

	return (
		<SafeAreaProvider>
			<KeyboardProvider>
				<SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
					{screen === null ? (
						<ScreenList onSelect={setScreen} />
					) : screen.ownHeader === true ? (
						<screen.component onBack={goBack} />
					) : (
						<>
							<Header title={screen.title} onBack={goBack} />
							<screen.component />
						</>
					)}
				</SafeAreaView>
			</KeyboardProvider>
		</SafeAreaProvider>
	)
}

function Header({ title, onBack }: { title: string; onBack?: () => void }) {
	return (
		<View style={styles.header}>
			{onBack !== undefined && (
				<Pressable onPress={onBack} hitSlop={12}>
					<Text style={styles.back}>‹ Back</Text>
				</Pressable>
			)}
			<Text style={styles.headerTitle}>{title}</Text>
		</View>
	)
}

function ScreenList({ onSelect }: { onSelect: (screen: Screen) => void }) {
	return (
		<View>
			<Header title="react-native-keyboard-avoiding-scroll" />
			{SCREENS.map(item => (
				<Pressable
					key={item.title}
					onPress={() => onSelect(item)}
					style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
					<Text style={styles.rowText}>{item.title}</Text>
				</Pressable>
			))}
		</View>
	)
}

const styles = StyleSheet.create({
	root: {
		flex: 1,
		backgroundColor: '#fff',
	},
	header: {
		flexDirection: 'row',
		alignItems: 'center',
		gap: 12,
		paddingHorizontal: 16,
		paddingVertical: 12,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: '#ccc',
	},
	back: {
		fontSize: 16,
		color: '#2f6fed',
	},
	headerTitle: {
		flexShrink: 1,
		fontSize: 16,
		fontWeight: '600',
		color: '#111',
	},
	row: {
		paddingHorizontal: 16,
		paddingVertical: 16,
		borderBottomWidth: StyleSheet.hairlineWidth,
		borderBottomColor: '#eee',
	},
	pressed: {
		backgroundColor: '#f2f2f2',
	},
	rowText: {
		fontSize: 16,
		color: '#111',
	},
})
