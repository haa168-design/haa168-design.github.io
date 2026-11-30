/* Receipt / invoice photos for money entries. Shared by the classic pages and the React app.
   window.tdPhotos.upload(entryId, file)  - shrinks the picture on the phone, then uploads it
   window.tdPhotos.view(entryId, t, done) - full-screen viewer to look at, add or delete photos */
(function () {
  const tok = () => localStorage.getItem("td_token"), auth = () => ({ authorization: "Bearer " + tok() });
  // Phone screenshots and camera photos are big; shrink to 1600 px JPEG (usually 100-300 KB) before sending.
  async function compress(file, max = 1280, q = 0.7) {
    const bmp = await createImageBitmap(file), s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas"); c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0, c.width, c.height);
    return new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error("Could not read this image")), "image/jpeg", q));
  }
  async function upload(id, file) {
    const blob = await compress(file);
    const r = await fetch(`/api/ledger/${id}/attachments`, { method: "POST", headers: { ...auth(), "content-type": "image/jpeg", "x-filename": encodeURIComponent(file.name || "photo.jpg") }, body: blob });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Upload failed");
  }
  async function view(id, t, done) {
    t = t || (s => s);
    const ov = document.createElement("div"); ov.className = "tdv"; document.body.appendChild(ov);
    const free = () => ov.querySelectorAll("img").forEach(i => URL.revokeObjectURL(i.src));
    const close = () => { free(); ov.remove(); done && done(); };
    async function render() {
      try {
        const list = await (await fetch(`/api/ledger/${id}/attachments`, { headers: auth() })).json();
        const urls = await Promise.all(list.map(async a => URL.createObjectURL(await (await fetch("/api/attachments/" + a.id, { headers: auth() })).blob())));
        free();
        ov.innerHTML = `<div class="tdv-bar"><b>${t("Photos")}</b><span style="flex:1"></span><label class="tdv-add">${t("Add photo")}<input type="file" accept="image/*" multiple style="position:absolute;opacity:0;width:1px;height:1px"></label><button class="g tdv-x">${t("Close")}</button></div>` +
          (list.length ? list.map((a, i) => `<figure><img src="${urls[i]}" alt=""><button class="g" data-del="${a.id}">${t("Delete")}</button></figure>`).join("") : `<p class="mu">${t("No photos yet")}</p>`);
        ov.querySelector(".tdv-x").onclick = close;
        ov.querySelector("input").onchange = async e => { const fl = [...e.target.files]; try { for (const f of fl) await upload(id, f); } catch (er) { alert(er.message); } render(); };
        ov.querySelectorAll("[data-del]").forEach(b => b.onclick = async () => { if (confirm(t("Delete") + "?")) { await fetch("/api/attachments/" + b.dataset.del, { method: "DELETE", headers: auth() }); render(); } });
      } catch (e) { alert(e.message); close(); }
    }
    render();
  }
  window.tdPhotos = { compress, upload, view };
})();
