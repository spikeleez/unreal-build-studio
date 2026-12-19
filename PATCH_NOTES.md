## [v2.7.1] — Hotfix · Gerenciamento de projetos no Hub

### Correções

- **Remover uma engine não joga mais os projetos para outra engine**: os projetos dela saem do Hub junto (com confirmação), e um projeto cuja engine não existe nunca é colocado na primeira engine da lista. Ele aparece em *Sem engine específica* até você vincular uma.
- **Projetos duplicados bloqueados na origem**: o app recusa um segundo perfil para o mesmo `.uproject`, venha ele do Hub, da detecção automática ou da importação.
- **Versão da engine comparada certo**: um projeto da 5.1 não é mais confundido com uma engine 5.10.
- Ao remover vários projetos de uma vez, o projeto ativo e a lista de engines ocultas não se sobrescrevem mais.

### Novidades

- **Verificar projetos**: novo botão no Hub que relê todos os `.uproject` e lista projetos duplicados, apagados do disco, na engine errada, com engine removida ou de Source sem engine. Cada item vem com a correção sugerida (remover, mover para a engine certa ou manter), e você confirma antes de aplicar.
- **Selecionar vários projetos**: botão *Selecionar* no Hub com seleção por projeto, por engine ou de todos, e *Remover do Hub* em lote.
- **Remover todos os projetos de uma engine** direto no menu (···) da engine.
