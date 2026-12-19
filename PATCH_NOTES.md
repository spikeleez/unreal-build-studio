## [v2.7.1] — Hotfix · Gerenciamento de projetos no Hub

### Correções

- **Remover uma engine não joga mais os projetos para outra engine**: os projetos dela saem do Hub junto (com confirmação), e um projeto cuja engine não existe nunca é colocado na primeira engine da lista. Ele aparece em *Sem engine específica* até você vincular uma.
- **Projetos duplicados bloqueados na origem**: o app recusa um segundo perfil para o mesmo `.uproject`, venha ele do Hub, da detecção automática ou da importação.
- **Versão da engine comparada certo**: um projeto da 5.1 não é mais confundido com uma engine 5.10.
- Ao remover vários projetos de uma vez, o projeto ativo e a lista de engines ocultas não se sobrescrevem mais.
- **Abas e opções sem piscar**: abas, plataformas e opções selecionáveis não mudam mais de tamanho ao serem escolhidas, e o destaque desliza entre as opções em vez de aparecer de repente.

### Novidades

- **Verificar projetos**: novo botão no Hub que relê todos os `.uproject` e lista projetos duplicados, apagados do disco, na engine errada, com engine removida ou de Source sem engine. Cada item vem com a correção sugerida (remover, mover para a engine certa ou manter), e você confirma antes de aplicar.
- **Selecionar vários projetos**: botão *Selecionar* no Hub com seleção por projeto, por engine ou de todos, e *Remover do Hub* em lote.
- **Remover todos os projetos de uma engine** direto no menu (···) da engine.
- **Navegação do projeto refeita**: a página do projeto ganhou uma barra lateral própria com todas as seções sempre visíveis (Visão geral, Build, Unreal, Git, Steam, Versionamento e Exportar perfil), e as páginas de cada seção abrem logo abaixo dela. Acabou a segunda fileira de abas, os botões *Voltar* no rodapé e o botão *Voltar ao Hub*: o topo mostra *Hub › Projeto*, e clicar em *Hub* volta para a lista.
- **Conteúdo centralizado**: todas as páginas do projeto usam a mesma coluna centralizada, com as ações da página no topo.
- **Barra lateral do app em grupos**: Hub e Histórico ficam separados de Fila, Nuvem e Notificações, e o Hub continua destacado enquanto você está dentro de um projeto.
