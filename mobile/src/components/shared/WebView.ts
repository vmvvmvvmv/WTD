import type { ComponentType, RefAttributes } from 'react';
import { WebView as RNWebView } from 'react-native-webview';
import type { WebViewProps } from 'react-native-webview';

// shortcut: react-native-webview 14.0.1 타입은 class WebView<P = undefined>의 props를 `WebViewProps & P`로 둬서
// @types/react 19.3에서 props가 never가 됨. 동작은 그대로 두고 타입만 바로잡는다. 라이브러리가 고치면 이 파일을 지우고 바로 import한다.
export const WebView = RNWebView as unknown as ComponentType<WebViewProps & RefAttributes<RNWebView>>;
