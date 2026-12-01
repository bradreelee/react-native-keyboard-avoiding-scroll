import { StyleSheet, Text, TextInput, View } from 'react-native'
import { KeyboardAvoidingScroll } from 'react-native-keyboard-avoiding-scroll'

const FIELDS = ['Name', 'Email', 'Phone', 'Address', 'City', 'Postal code', 'Memo']

/** The smallest useful setup: a form that keeps the focused field visible. */
export function BasicScreen() {
	return (
		<KeyboardAvoidingScroll
			bottomOffset={24}
			contentContainerStyle={styles.content}>
			<Text style={styles.title}>Shipping address</Text>
			{FIELDS.map(label => (
				<View key={label} style={styles.field}>
					<Text style={styles.label}>{label}</Text>
					<TextInput
						placeholder={label}
						style={styles.input}
						multiline={label === 'Memo'}
					/>
				</View>
			))}
		</KeyboardAvoidingScroll>
	)
}

const styles = StyleSheet.create({
	content: {
		padding: 16,
		gap: 16,
		backgroundColor: '#fff',
	},
	title: {
		fontSize: 22,
		fontWeight: '700',
		color: '#111',
		marginBottom: 120,
	},
	field: {
		gap: 6,
	},
	label: {
		fontSize: 13,
		color: '#666',
	},
	input: {
		minHeight: 48,
		borderWidth: 1,
		borderColor: '#ccc',
		borderRadius: 8,
		paddingHorizontal: 12,
		paddingVertical: 12,
		fontSize: 16,
		color: '#111',
	},
})
