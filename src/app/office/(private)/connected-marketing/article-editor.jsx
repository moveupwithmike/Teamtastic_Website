"use client";

import { useState } from "react";
import styles from "./report.module.css";

function Channel({ channel }) {
  const [text,setText] = useState(channel.text);
  const edited = text !== channel.text;
  return <div className={styles.variant}>
    <label>
      <strong>{channel.label}</strong>
      <textarea className={styles.editor} value={text} onChange={event => setText(event.target.value)}
        aria-label={channel.label + " preview"} autoComplete="off" spellCheck={false} maxLength={1800} />
    </label>
    <small>Tracked link · fixed in preview</small>
    <p><code>{channel.url}</code></p>
    <div className={styles.line}>
      <p>{edited ? "Edited on this device · separate review required" : "Unapproved preview"} · {text.length + channel.url.length + 2} characters with link</p>
      {edited && <button type="button" className={styles.reset} onClick={() => setText(channel.text)}>Reset {channel.label} copy</button>}
    </div>
  </div>;
}

export default function ArticleEditor({ channels }) {
  return channels.map(channel => <Channel key={channel.label} channel={channel}/>);
}
