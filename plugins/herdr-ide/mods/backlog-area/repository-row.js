// One repository in the Repositories tab of the Backlog settings dialog: its short name, whether it is
// shown, whether the scout may look at it, and its clone folder. What a change does to the list is
// ./repositories.js's.

import { div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { button as buttonStyle } from "./backlog-theme.js";
import { withChange, withoutRepository } from "./repositories.js";

// `r` is the entry and `alias` the element for its short name; `problem` says what is wrong with its
// clone folder, or is null. change(cx, apply) keeps apply(list), chooseClone(cx, repository) asks for a
// folder, and switchView(t, on) is the dialog's switch.
export function repositoryRow(t, r, { alias, problem, change, chooseClone, switchView }) {
  const { repository, folder, shown, scout } = r;
  const small = (id, label, onClick) => buttonStyle(div().id(`${id}-${repository}`)).flex_none().h(24).text_size(11).cursor_pointer().on_click((_e, cx) => onClick(cx)).child(label);
  const toggle = (id, label, on, tip, next) => h_flex().id(`${id}-${repository}`).flex_none().gap(6).items_center().cursor_pointer()
    .tooltip(tip)
    .on_click((_e, cx) => change(cx, (l) => withChange(l, repository, next)))
    .child(div().text_size(11).text_color(t.muted).child(label))
    .child(switchView(t, on));
  return v_flex().id(`listed-${repository}`).flex_none().py(4).border_b(1).border_color(t.border)
    .child(h_flex().flex_none().h(28).px(8).gap(8).items_center()
      .child(div().w(130).flex_none().child(alias))
      .child(div().flex_1().min_w(0).truncate().text_color(shown ? t.foreground : t.muted).child(repository))
      .child(toggle("listed-shown", shown ? "Shown" : "Hidden", shown, shown ? "Hide it from Reviews, New session and the GitHub accounts" : "Show it again", { shown: !shown }))
      .child(small("listed-remove", "Remove", (cx) => change(cx, (l) => withoutRepository(l, repository)))))
    .child(h_flex().flex_none().h(28).px(8).gap(8).items_center()
      .child(div().flex_1().min_w(0).truncate().text_size(12).text_color(t.muted).child(folder ?? "No clone folder: New session, its changes and reviews need one"))
      .child(toggle("listed-scout", "Scout", scout, scout ? "Keep the scout out of this repository" : "Let the scout look for improvements in this repository", { scout: !scout }))
      .child(small("listed-folder", "Choose…", (cx) => chooseClone(cx, repository)))
      .when(folder !== null, (el) => el.child(small("listed-clear", "Clear", (cx) => change(cx, (l) => withChange(l, repository, { folder: null }))))))
    .when(problem !== null, (el) => el.child(div().flex_none().px(8).pb(4).text_size(11).text_color(t.errorText).child(problem)));
}
