# react-native-keyboard-avoiding-scroll

A ScrollView that keeps the focused input above the keyboard.

The decisions (when to scroll, how far, when to wait for layout) live in a
pure reducer that runs on the UI thread. Keyboard frames, focus changes and
layout reports go in as events; a scroll or a "wait for this" comes out as an
effect. That keeps the timing-sensitive parts testable without a device: the
reducer has unit tests for the edge cases below.

> Status: early (0.x). The API may change before 1.0.

## Handles

- Keyboard opening, growing (suggestion bar, emoji keyboard) and closing, on
  iOS and Android, following the keyboard frame by frame.
- Content shorter than the screen: a spacer is added below the content so the
  field can still scroll above the keyboard, and removed when it closes.
- Focus moving to another field while the keyboard is open or still opening.
- A multiline field growing while you type.
- Layout reports arriving in any order. The scroll waits until the measured
  content height includes the spacer, instead of a fixed number of frames.

## Install

```sh
npm install react-native-keyboard-avoiding-scroll
```

Peer dependencies (install them if your app does not have them yet):

| Package                            | Version    |
| ---------------------------------- | ---------- |
| `react`                            | `>=19.0.0` |
| `react-native`                     | `>=0.79.0` |
| `react-native-reanimated`          | `>=4.0.0`  |
| `react-native-worklets`            | `>=0.5.0`  |
| `react-native-keyboard-controller` | `>=1.22.0` |

Follow the setup of each: the Reanimated/Worklets Babel plugin, and
`KeyboardProvider` from react-native-keyboard-controller at the app root.

## Usage

```tsx
import { KeyboardProvider } from 'react-native-keyboard-controller'
import { KeyboardAvoidingScroll } from 'react-native-keyboard-avoiding-scroll'

export function App() {
	return (
		<KeyboardProvider>
			<KeyboardAvoidingScroll bottomOffset={24} contentContainerStyle={{ padding: 16, gap: 16 }}>
				<TextInput placeholder="Name" />
				<TextInput placeholder="Email" />
				<TextInput placeholder="Memo" multiline />
			</KeyboardAvoidingScroll>
		</KeyboardProvider>
	)
}
```

### Props

| Prop                    | Type                                      | Default | Description                                                         |
| ----------------------- | ----------------------------------------- | ------- | ------------------------------------------------------------------- |
| `bottomOffset`          | `number`                                  | `16`    | Space to keep between the focused input and the keyboard top.       |
| `contentContainerStyle` | `StyleProp<ViewStyle>`                    |         | Style of the view that wraps the children.                          |
| `style`                 | `StyleProp<ViewStyle>`                    |         | Style of the outer view.                                            |
| `onLayout`              | `(event: LayoutChangeEvent) => void`      |         | Forwarded from the ScrollView.                                      |
| `onContentSizeChange`   | `(width: number, height: number) => void` |         | Forwarded from the ScrollView. The height includes the spacer.      |

Not supported yet: `stickyHeaderIndices` (the children are wrapped in one
view), a forwarded ref, and other ScrollView props.

### The reducer

`reduceKeyboardAvoidingScroll` and its types are exported for testing or for
building your own adapter:

```ts
import {
	createInitialKeyboardAvoidingState,
	reduceKeyboardAvoidingScroll,
} from 'react-native-keyboard-avoiding-scroll'

const { state, effects } = reduceKeyboardAvoidingScroll(
	createInitialKeyboardAvoidingState(),
	{ type: 'viewport', height: 800 },
	{ bottomOffset: 16, windowHeight: 800 },
)
```

It has three phases:

- `stable`: no scroll is pending. Keyboard frames scroll right away when the
  content can reach the target.
- `awaitingFocusMeasurement`: focus moved to another field; waits for its
  position to be measured.
- `awaitingScrollRange`: the target is known but the content cannot scroll
  that far yet; the spacer grows and the reducer waits for the layout to
  include it.

## Example

[`example/src`](example/src) has screens you can drop into any app that has
the peer dependencies (plus `react-native-safe-area-context` for the example
shell):

- **Demo** screens that look like a product: a money transfer form, a support
  form with a growing field, and a long shipping address form with a toolbar
  above the keyboard.
- **QA** screens, each with the steps to check and what PASS and FAIL look
  like.

Render `App` from `example/src/App.tsx` as your root component to try them.

## Development

```sh
npm install
npm test          # reducer unit tests
npm run typecheck
npm run build     # lib/ via react-native-builder-bob
```

## License

MIT
