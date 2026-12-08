import { router } from "expo-router";
import { PUSHED_BY_FOLD_PARAM } from "../../../shared/layout/fold-rule";

/** Opens a day of Home's week as its own page, as the open Duo shows it beside the week. */
export function openHomeDay(date: string) {
  router.push({ pathname: "/(tabs)/home/day", params: { date, [PUSHED_BY_FOLD_PARAM]: "1" } });
}
