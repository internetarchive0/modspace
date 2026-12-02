export function createControllers(service) {
  const run = (method, args, status = 200) => async (req, res) => res.status(status).json(await service[method](...args(req)));
  const body = r => r.validated.body;
  const id = r => r.validated.params.id;
  return {
    listComments: run('listComments', r => [id(r), r.validated.query]),
    listReplies: run('listReplies', r => [id(r), r.validated.params.commentId, r.validated.query]),
    createComment: run('createComment', r => [id(r), body(r), r.user], 201),
    deleteComment: run('deleteComment', r => [id(r), r.user]),
    register: run('register', r => [body(r)], 201), login: run('login', r => [body(r)]),
    updateProfile: run('updateProfile', r => [body(r), r.user]),
    updateGame: run('updateGame', r => [id(r), body(r)]),
    me: run('me', r => [r.user]), games: run('games', () => []), createGame: run('createGame', r => [body(r)], 201),
    listMods: run('listMods', r => [r.validated.query]), findMod: run('findMod', r => [id(r)]),
    createMod: run('createMod', r => [body(r), r.user], 201), updateMod: run('updateMod', r => [id(r), body(r), r.user]),
    deleteMod: run('deleteMod', r => [id(r), r.user]), releases: run('releases', r => [id(r)]),
    createRelease: run('createRelease', r => [id(r), body(r), r.user], 201),
    deleteRelease: run('deleteRelease', r => [id(r), r.validated.params.releaseId, r.user])
  };
}
