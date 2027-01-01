import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useState } from "react";
import type { ChatSession, ChatTurn } from "../../hooks/useAIChat";
import { resolveChatBudget } from "../../lib/uraiBudget";
import { blankSession } from "../../lib/uraiProject";
import { ChatView, type ChatViewProps } from "./ChatView";
import { visibleReply } from "./ChatTranscript";

function Fixture({ onSend, turns = [] }: { onSend: ChatViewProps["onSend"]; turns?: ChatTurn[] }) {
  const [session, update] = useState<ChatSession>(() => ({
    ...blankSession("draft-b"),
    turns,
    title: "Double ending",
  }));
  const chat = {
    ready: true,
    activeSession: session,
    activeSessionId: session.id,
    sessions: [session],
    turns,
    patchSession: (id: string, patch: Partial<ChatSession>) =>
      update((prev) => (prev.id === id ? { ...prev, ...patch } : prev)),
  } as ChatViewProps["chat"];
  return (
    <ChatView
      chat={chat}
      config={{ provider: "ollama", model: "example" } as ChatViewProps["config"]}
      anchor="Second draft"
      activeScript="First draft"
      nameForOrigin={() => "Second draft"}
      onFocus={vi.fn()}
      onSource={vi.fn()}
      onSend={onSend}
      mentions={["Ending notes.md"]}
      context={resolveChatBudget("fixture")}
      onManage={vi.fn()}
      canRevoke={false}
      onRevoke={vi.fn()}
    />
  );
}

describe("ChatView", () => {
  it("hides incomplete protocol markers and hidden reasoning between snapshots", () => {
    for (const marker of ['{"tool":', "<think>", "```json"]) {
      for (let end = 1; end <= marker.length; end++) {
        expect(visibleReply("Answer\n" + marker.slice(0, end), true)).toBe("Answer");
      }
    }
    expect(
      visibleReply(
        '<think>do not show this</think>ஒரு யோசனை\n```json\n{"tool":"read_passage",\n"args":{"id":"s1"}}\n```',
      ),
    ).toBe("ஒரு யோசனை");
    expect(visibleReply("Answer<thi", true)).toBe("Answer");
    expect(visibleReply('{"ordinary": "response"}')).toBe('{"ordinary": "response"}');
  });

  it("keeps external images inert and refuses unsafe links", () => {
    const content = "![image](https://example.test/a.png) [unsafe](javascript:bad) <b>plain</b>";
    const { container } = render(<Fixture onSend={vi.fn()} turns={[{ id: 1, content, role: "assistant" }]} />);
    expect(container.querySelector("article img, article a, article b")).toBeNull();
    expect(screen.getByText("unsafe")).toBeInTheDocument();
  });

  it("composes multiline Tamil questions, waits for composition and preserves the draft across History", () => {
    const send = vi.fn();
    render(<Fixture onSend={send} />);
    const draft = "முடிவு\nமாறுமா?";
    const input = screen.getByRole("textbox", { name: "Message UrAI" });
    fireEvent.change(input, { target: { value: draft } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: true });
    fireEvent.keyDown(input, { key: "Enter", isComposing: true });
    expect(send).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "History" }));
    const search = screen.getByRole("textbox", { name: "Search history" });
    fireEvent.change(search, { target: { value: "nonmatching" } });
    expect(screen.getByText(/No chats found/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    const resumed = screen.getByRole("textbox", { name: "Message UrAI" });
    expect(resumed).toHaveValue(draft);
    fireEvent.keyDown(resumed, { key: "Enter" });
    expect(send).toHaveBeenCalledWith(draft, undefined, false);
    expect(send).toHaveBeenCalledTimes(1);
  });

  it("retains an earlier answer while revising its question", () => {
    const send = vi.fn();
    render(
      <Fixture
        onSend={send}
        turns={[
          { id: 9, role: "user", content: "Why now?" },
          { id: 10, role: "assistant", content: "A stranger arrives." },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    const input = screen.getByRole("textbox", { name: "Message UrAI" });
    expect(input).toHaveValue("Why now?");
    fireEvent.change(input, { target: { value: "Why not earlier?" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(send).toHaveBeenCalledWith("Why not earlier?", 0, false);
    expect(screen.getByText("A stranger arrives.")).toBeInTheDocument();
  });
});
