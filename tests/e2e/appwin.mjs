// The app opens a hidden YouTube Music window too; find Ember's own window.
export async function appWindow(app, hash = "") {
  const isOurs = (p) => !p.url().startsWith("https://") && (hash ? p.url().endsWith("#" + hash) : !p.url().includes("#mini"));
  for (let i = 0; i < 100; i++) {
    const w = app.windows().find(isOurs);
    if (w) return w;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("app window not found");
}
