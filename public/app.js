const log = document.getElementById("log");
const sessionIdLabel = document.getElementById("sessionIdLabel");
const composer = document.getElementById("composer");
const messageInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const newSessionBtn = document.getElementById("newSessionBtn");

let sessionId = null;

function addMessage(role, text, meta) {
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.textContent = text;

  if (meta) {
    const metaEl = document.createElement("div");
    metaEl.className = "meta";
    metaEl.innerHTML = meta;
    el.appendChild(metaEl);
  }

  log.appendChild(el);
  log.scrollTop = log.scrollHeight;
}

function tutorMeta(response) {
  const parts = [];
  if (response.curriculumCitations?.length) {
    parts.push(`citations: ${response.curriculumCitations.join(", ")}`);
  }
  parts.push(`confidence: ${response.confidence}`);
  if (response.misconception) {
    parts.push(`misconception: ${response.misconception}`);
  }
  if (response.safetyFlags?.length) {
    parts.push(`<span class="flag">flags: ${response.safetyFlags.join(", ")}</span>`);
  }
  return parts.join(" · ");
}

async function startSession() {
  log.innerHTML = "";
  const res = await fetch("/api/sessions", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({}),
  });
  const data = await res.json();
  sessionId = data.sessionId;
  sessionIdLabel.textContent = sessionId.slice(0, 8);
  addMessage("tutor", "Hi! I'm Wavy Tutor. Ask me a fractions question, or try answering one — I'll help you think it through.");
}

composer.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text || !sessionId) return;

  addMessage("learner", text);
  messageInput.value = "";
  sendBtn.disabled = true;
  const thinkingEl = document.createElement("div");
  thinkingEl.className = "msg tutor";
  thinkingEl.id = "thinking";
  thinkingEl.textContent = "…thinking (local models can take a little while)";
  log.appendChild(thinkingEl);
  log.scrollTop = log.scrollHeight;

  try {
    const res = await fetch(`/api/sessions/${sessionId}/messages`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: text }),
    });
    document.getElementById("thinking")?.remove();

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      addMessage("tutor", `Something went wrong: ${err.error ?? res.status}`);
      return;
    }

    const data = await res.json();
    addMessage("tutor", `${data.tutorMessage}\n\n${data.nextQuestion}`, tutorMeta(data));
  } catch (err) {
    document.getElementById("thinking")?.remove();
    addMessage("tutor", "Could not reach the server. Is it running?");
  } finally {
    sendBtn.disabled = false;
    messageInput.focus();
  }
});

newSessionBtn.addEventListener("click", startSession);

startSession();
