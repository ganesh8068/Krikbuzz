import { config } from "../config/env";
import { useState, useEffect, useRef } from "react";
import type { Message, Session } from "../types";
import { api } from "../services/api";
import { Modal } from "../components/Modal";
export const reactions = ["🔥", "👏", "❤️", "😮", "🇮🇳", "🇦🇺"];
export function Login({
  done,
  close,
}: {
  done: (s: Session) => void;
  close: () => void;
}) {
  const [signup, set] = useState(false),
    [error, fail] = useState("");
  const label = signup ? "Create account" : "Sign in";
  return (
    <Modal id="auth" label={label} onClose={close}>
      <button id="close" aria-label="Close" onClick={close}>
        ×
      </button>
      <h2>{label}</h2>
      <form
        id="login"
        onSubmit={async (e) => {
          e.preventDefault();
          try {
            done(
              await api<Session>(
                "auth/" + (signup ? "signup" : "login"),
                Object.fromEntries(new FormData(e.currentTarget)),
              ),
            );
          } catch (err) {
            fail((err as Error).message);
          }
        }}
      >
        {signup && (
          <input name="name" placeholder="Name" required maxLength={40} />
        )}
        <input
          name="email"
          autoComplete="email"
          type="email"
          required
          placeholder="Email"
        />
        <input
          name="password"
          autoComplete={signup ? "new-password" : "current-password"}
          type="password"
          minLength={6}
          required
          placeholder="Password"
        />
        <button>{label}</button>
      </form>
      <p id="error" role="alert">
        {error}
      </p>
      <button
        id="switch"
        onClick={() => {
          set(!signup);
          fail("");
        }}
      >
        {signup ? "Already registered? Sign in" : "New here? Create account"}
      </button>
    </Modal>
  );
}
export function Chat({
  messages,
  send,
}: {
  messages: Message[];
  send: (t: string) => Promise<boolean>;
}) {
  const [text, set] = useState(""),
    [pending, busy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (box.current) box.current.scrollTop = box.current.scrollHeight;
  }, [messages]);
  return (
    <div id="chat">
      <div id="messages" ref={box}>
        {messages.length
          ? messages.map((m) => (
              <p key={m.id}>
                <b>{m.name}</b> {m.text}
              </p>
            ))
          : "Start the conversation."}
      </div>
      <div id="cheers">
        {["👏", "🔥", "🇮🇳", "🇦🇺", "🙌", "❤️"].map((x) => (
          <button
            key={x}
            disabled={pending || text.length + x.length > 280}
            onClick={() => set(text + x)}
          >
            {x}
          </button>
        ))}
      </div>
      <form
        id="say"
        onSubmit={async (e) => {
          e.preventDefault();
          busy(true);
          if (await send(text)) set("");
          busy(false);
        }}
      >
        <input
          required
          disabled={pending}
          maxLength={280}
          aria-label="Chat message"
          value={text}
          onChange={(e) => set(e.target.value)}
          placeholder="Join the conversation…"
        />
        <button disabled={pending} aria-label="Send message">
          <i className="send" />
        </button>
      </form>
    </div>
  );
}
interface Recognition {
  lang: string;
  onresult: (e: { results: { transcript: string }[][] }) => void;
  onerror: () => void;
  start: () => void;
}
export function Ask() {
  const [question, set] = useState(""),
    [answer, show] = useState("");
  const Speech = (
    window as Window & { webkitSpeechRecognition?: new () => Recognition }
  ).webkitSpeechRecognition;
  const id = useRef(0);
  async function ask(q: string) {
    set(q);
    const n = ++id.current;
    show("Checking the scorecard…");
    try {
      const r = await api<{ answer: string }>("ask", { question: q });
      if (id.current === n) show(r.answer);
    } catch (err) {
      show((err as Error).message);
    }
  }
  return (
    <section className="card ask">
      <h2>
        <i className="spark" /> Ask the match <small>AI</small>
      </h2>
      <div id="answer" role="status">
        {answer}
      </div>
      <form
        id="ask"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
      >
        <input
          required
          maxLength={300}
          aria-label="Ask the match"
          placeholder="Ask about this match…"
          value={question}
          onChange={(e) => set(e.target.value)}
        />
        {Speech && (
          <button
            id="voice"
            type="button"
            aria-label="Voice input"
            onClick={() => {
              const r = new Speech();
              r.lang = config.voiceLanguage;
              r.onresult = (e) => void ask(e.results[0][0].transcript);
              r.onerror = () => show("Voice input unavailable.");
              show("Listening…");
              r.start();
            }}
          >
            <i className="mic" />
          </button>
        )}
        <button aria-label="Ask">
          <i className="arrow" />
        </button>
      </form>
      <div className="prompts">
        {[
          "Who’s batting?",
          "Top scorer?",
          "Run rate?",
          "Last ball?",
          "Last wicket?",
          "Partnership?",
        ].map((x) => (
          <button key={x} onClick={() => ask(x)}>
            {x}
          </button>
        ))}
      </div>
    </section>
  );
}
