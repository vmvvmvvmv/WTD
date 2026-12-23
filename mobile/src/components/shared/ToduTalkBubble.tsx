import { Pressable, Text, View } from 'react-native';

import { DoodleIcon } from './DoodleIcon';
import { nyang } from '../../features/todu/toduBrief';
import type { ToduChoice } from '../../features/todu/toduTalk';
import { styles } from '../../styles/appStyles';
import { currentAccent } from '../../theme/appTheme';
import { textColors } from '../../theme/bauhaus';

export const TALK_W = 240;

// 고르는 대화: 토두의 말(남색)과 고를 말(흰색 + 아이콘)을 따로 뗀 말풍선 둘로 보여 줌
export function ToduTalkBubble({ bottom, choices, left, onChoose, onTouch, say, tailX }: {
  bottom: number;
  choices: readonly ToduChoice[];
  left: number;
  onChoose: (choice: ToduChoice) => void;
  onTouch: () => void;
  say: string;
  tailX: number;
}) {
  const tone = currentAccent();
  return (
    <View accessibilityLiveRegion="polite" onTouchStart={onTouch} style={{ bottom, left, position: 'absolute', width: TALK_W }}>
      {say ? <Text style={[styles.toduTalkSay, { backgroundColor: tone.blueText }]}>{nyang(say)}</Text> : null}
      <View style={[styles.toduTalk, { borderColor: tone.blueLine }]}>
        {choices.map((choice, index) => (
          <Pressable
            accessibilityRole="button"
            key={choice.label}
            onPress={() => onChoose(choice)}
            style={({ pressed }) => [styles.toduTalkChoice, { backgroundColor: pressed ? tone.blueSoft : '#FFFFFF', borderTopColor: tone.blueLine }, index === 0 && { borderTopWidth: 0 }]}
          >
            <DoodleIcon name={choice.icon} size={20} />
            <Text style={[styles.toduTalkChoiceText, { color: choice.quiet ? textColors.secondary : tone.blueText }]}>{choice.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.toduBubbleTail, { alignSelf: 'flex-start', borderTopColor: tone.blueLine, marginLeft: tailX - 6 }]} />
    </View>
  );
}
