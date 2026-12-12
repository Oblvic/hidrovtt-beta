// Identidade compartilhada pelo servidor e pelas duas mesas.
(function (root) {
  function ownerOf(player) {
    return player && (player.characterId || (player.playerId ? `u:${player.playerId}` : ''));
  }
  function ownsToken(player, token) {
    return !!player && !!token && !!token.owner && (
      (!!player.characterId && token.owner === player.characterId) ||
      (!!player.playerId && token.owner === `u:${player.playerId}`)
    );
  }
  const api = { ownerOf, ownsToken };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.HidroIdentity = api;
})(typeof window !== 'undefined' ? window : globalThis);
