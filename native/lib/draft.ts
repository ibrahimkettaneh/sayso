import type { ImageSourcePropType } from "react-native";
import type { DraftItem as CoreDraftItem } from "../../shared/message";

/** A message item whose picture is a React Native image source. */
export type DraftItem = CoreDraftItem<ImageSourcePropType>;
