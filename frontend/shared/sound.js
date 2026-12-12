// Sons da cena: cada som colocado no mapa toca para quem está dentro do raio dele,
// mais alto quanto mais perto. Raio 0 = a cena toda ouve.
//
//   const snd = HidroSound.create({ url: (arquivo) => endereço });
//   snd.update(cena, ouvintes);  // ouvintes = [{ x, y }] (tokens de quem ouve) ou null = ouve tudo
//   snd.setMuted(true); snd.stopAll();
(function () {
  function create({ url }) {
    const players = new Map(); // id -> { audio, key }
    let muted = false;

    function level(s, scene, listeners) {
      if (!s.playing) return 0;
      if (!(s.radius > 0) || !listeners) return s.volume;
      const r = s.radius * scene.cell;
      let best = 0;
      for (const p of listeners) {
        const d = Math.hypot(p.x - s.x, p.y - s.y);
        if (d <= r) best = Math.max(best, 1 - (d / r) * 0.85); // na borda ainda dá para ouvir baixinho
      }
      return s.volume * best;
    }

    function update(scene, listeners) {
      const list = (scene && scene.sounds) || [];
      const keep = new Set();
      for (const s of list) {
        keep.add(s.id);
        const key = `${s.asset}|${s.at || 0}`;
        let p = players.get(s.id);
        if (p && p.key !== key) { p.audio.pause(); p = null; }
        if (!p) {
          const audio = new Audio();
          audio.preload = 'auto';
          audio.src = url(s.asset);
          p = { audio, key, ended: false };
          audio.addEventListener('ended', () => { p.ended = true; });
          players.set(s.id, p);
        }
        p.audio.loop = !!s.loop;
        const v = muted ? 0 : level(s, scene, listeners);
        p.audio.volume = Math.max(0, Math.min(1, v));
        // som sem repetição toca uma vez por "play" do mestre
        if (s.playing && v > 0 && p.audio.paused && !p.ended) p.audio.play().catch(() => {});
        if ((!s.playing || v <= 0) && !p.audio.paused) p.audio.pause();
        if (!s.playing) { p.ended = false; if (p.audio.currentTime) p.audio.currentTime = 0; }
      }
      for (const [id, p] of players) if (!keep.has(id)) { p.audio.pause(); players.delete(id); }
    }

    function stopAll() {
      for (const p of players.values()) p.audio.pause();
      players.clear();
    }

    // Prévia de um arquivo da biblioteca (botão ▶ nos Ativos)
    let preview = null;
    function previewFile(file) {
      if (preview && preview.file === file && !preview.audio.paused) { preview.audio.pause(); preview = null; return false; }
      if (preview) preview.audio.pause();
      const audio = new Audio(url(file));
      audio.volume = 0.8;
      audio.play().catch(() => {});
      preview = { file, audio };
      audio.addEventListener('ended', () => { if (preview && preview.audio === audio) preview = null; });
      return true;
    }
    const previewing = () => (preview && !preview.audio.paused ? preview.file : null);

    return { update, stopAll, previewFile, previewing, setMuted(m) { muted = !!m; }, get muted() { return muted; } };
  }
  window.HidroSound = { create };
})();
