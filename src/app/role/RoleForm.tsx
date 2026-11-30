"use client";
import { useActionState } from "react";
import { chooseRole, type RoleState } from "./actions";

export function RoleForm() {
  const [state, action, pending] = useActionState<RoleState, FormData>(chooseRole, { result: "" });
  return (
    <form action={action} className="card narrow">
      <fieldset>
        <legend>역할(한 번 정하면 바꿀 수 없습니다)</legend>
        <label className="choice">
          <input type="radio" name="role" value="setter" required /> 출제자: 대회를 열고 문항을 넣습니다
        </label>
        <label className="choice">
          <input type="radio" name="role" value="player" /> 응시자: 대회에 응시합니다
        </label>
      </fieldset>
      <label>
        표시 이름(순위표에 보입니다)
        <input name="display_name" maxLength={30} required aria-describedby="name-help" />
      </label>
      <p id="name-help" className="hint">실명을 쓰지 않습니다. 이메일도 쓰지 않습니다(1~30자).</p>
      <button type="submit" className="btn-primary" disabled={pending}>
        {pending ? "정하는 중" : "역할 정하기"}
      </button>
      <p data-testid="result" role="status" className={`result${/^(막힘|실패):/.test(state.result) ? " is-error" : ""}`}>{state.result}</p>
    </form>
  );
}
