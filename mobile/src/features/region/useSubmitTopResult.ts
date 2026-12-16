import { useEffect, useLayoutEffect, useRef } from 'react';
import { Keyboard } from 'react-native';

// 키보드 검색 버튼: 맨 위 결과로 바로 갑니다. 아직 찾는 중이면 결과가 오자마자 갑니다('부산역' 치고 바로 눌러도 되게).
// 검색어를 바꾸면(searchText) 기다리던 것은 취소합니다.
// canPick: 맨 위 결과를 바로 골라도 되는지(예: 홈은 동네·주소만). 안 되면 키보드만 닫아 목록에서 고르게 합니다.
export function useSubmitTopResult<T>(results: T[], isSearching: boolean, searchText: string, onPick: (result: T) => void, canPick: (result: T) => boolean = () => true) {
  const pendingRef = useRef(false);
  const onPickRef = useRef(onPick);
  const canPickRef = useRef(canPick);
  useLayoutEffect(() => { onPickRef.current = onPick; canPickRef.current = canPick; });

  useEffect(() => {
    pendingRef.current = false;
  }, [searchText]);

  useEffect(() => {
    if (!pendingRef.current || isSearching) return;
    pendingRef.current = false;
    pickOrDismiss(results[0], canPickRef.current, onPickRef.current);
  }, [isSearching, results]);

  return () => {
    if (!searchText.trim()) return;
    if (!isSearching && results[0]) pickOrDismiss(results[0], canPickRef.current, onPickRef.current);
    else pendingRef.current = true;
  };
}

function pickOrDismiss<T>(result: T | undefined, canPick: (result: T) => boolean, onPick: (result: T) => void) {
  if (result && canPick(result)) onPick(result);
  else Keyboard.dismiss();
}
