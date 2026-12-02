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
| `react-native-reanimated`          | `>=4.1.0`  |
| `react-native-worklets`            | `>=0.5.0`  |
| `react-native-keyboard-controller` | `>=1.20.0` |

CI type-checks, tests and builds against both ends of these ranges. Only the
tested versions (React Native 0.86, Reanimated 4.6, Worklets 0.12,
keyboard-controller 1.22) have also been checked by hand on devices.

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

All `ScrollView` props are passed through, except the ones listed under
[Supported scope](#supported-scope). On top of them:

| Prop                    | Type                                     | Default | Description                                                    |
| ----------------------- | ---------------------------------------- | ------- | -------------------------------------------------------------- |
| `bottomOffset`          | `number`                                 | `16`    | Space to keep between the focused input and the keyboard top. A larger value while the keyboard is open scrolls the input up again. |
| `contentContainerStyle` | `StyleProp<ViewStyle>`                   |         | Style of the view that wraps the children.                     |
| `style`                 | `StyleProp<ViewStyle>`                   |         | Style of the outer view.                                       |
| `scrollViewStyle`       | `StyleProp<ViewStyle>`                   |         | Style of the ScrollView itself.                                |
| `ScrollViewComponent`   | `ComponentType<ScrollViewProps>`         |         | Rendered instead of React Native's ScrollView. See below.      |
| `ref`                   | `Ref<KeyboardAvoidingScrollRef>`         |         | The underlying ScrollView (`scrollTo`, `scrollToEnd`).         |
| `onReducerStep`         | `(step: KeyboardAvoidingStep) => void`   |         | Called after every reducer turn. For recording sessions; see below. |

`onContentSizeChange` reports a height that includes the keyboard spacer.

### A custom ScrollView

Pass react-native-gesture-handler's `ScrollView` so scrolling works together
with its gestures (swipeable rows, pan gestures, bottom sheets):

```tsx
import { ScrollView } from 'react-native-gesture-handler'

<KeyboardAvoidingScroll ScrollViewComponent={ScrollView} simultaneousHandlers={pan}>
	…
</KeyboardAvoidingScroll>
```

The component must render a ScrollView and forward its ref to it. Its own
props are passed through, and `ref` takes the type of its ref. Define it at
module level: a different component remounts the ScrollView.

### A bottomOffset that changes

`bottomOffset` can follow a measured view, such as a CTA button above the
keyboard:

```tsx
const [ctaHeight, setCtaHeight] = useState(0)

<KeyboardAvoidingScroll bottomOffset={16 + ctaHeight}>…</KeyboardAvoidingScroll>
<KeyboardStickyView>
	<CtaButton onLayout={e => setCtaHeight(e.nativeEvent.layout.height)} />
</KeyboardStickyView>
```

When the offset grows while the keyboard is open, the focused input scrolls
up again. When it shrinks, nothing scrolls on purpose. If the CTA takes
layout space below the ScrollView, as above, a shorter CTA makes the
ScrollView taller and the ScrollView may clamp its offset: the content then
moves down together with the CTA top, and the input stays above it.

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

### Recording a session and replaying it in a test

The reducer's inputs and outputs are plain data, so a session on a device can
become a test. Pass `onReducerStep` to collect each turn: the state before and
after, the event, the env (`bottomOffset`, `windowHeight`) and the effects.

```tsx
const steps = useRef<KeyboardAvoidingStep[]>([])

<KeyboardAvoidingScroll onReducerStep={__DEV__ ? step => steps.current.push(step) : undefined}>
```

Turn them into a recording, share its JSON from the device, then replay it
against the current reducer:

```ts
import {
	createKeyboardAvoidingRecording,
	replayKeyboardAvoidingRecording,
} from 'react-native-keyboard-avoiding-scroll'

const recording = createKeyboardAvoidingRecording(steps.current, { platform: Platform.OS })
// …later, in a test:
const replayed = replayKeyboardAvoidingRecording(recording)
```

A recording keeps only the state it started from, then each event, env and
the effects the device ran. Every later state is computed again on replay,
which keeps the JSON small enough for a share sheet, and lets a recording
start in the middle of a session. Leave `onReducerStep` unset in
production: while it is set, every keyboard frame also hops to the JS
thread.

The QA screens in the example have "Record" and "Share" buttons that do this.
Recordings saved under `src/__tests__/recordings` are replayed by the test
suite, and every step must keep the reducer's invariants.

## Supported scope

Not supported yet:

- `FlatList`, `SectionList` and other virtualized lists. Only a ScrollView
  with its children rendered is supported.
- `horizontal`, `stickyHeaderIndices` and `StickyHeaderComponent`: the
  children are wrapped in one view, so sticky header indices would point at
  the wrong view.
- `automaticallyAdjustKeyboardInsets`: always off, so iOS does not avoid the
  keyboard a second time.
- Inputs inside a nested ScrollView. Only inputs whose closest ScrollView is
  this one move it; others are ignored, the same as in
  react-native-keyboard-controller's `KeyboardAwareScrollView`.
- Caret tracking in a tall multiline input. The bottom edge of the input is
  what is kept above the keyboard, not the caret. On iOS the system keeps the
  caret visible anyway (checked with a 30-line input); on Android this has
  not been checked.
- Web, since react-native-keyboard-controller does not support it.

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
