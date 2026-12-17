## [v2.3.1] — Hotfix · Pull isolado de branch específica

### Correções

- **Pull isolado de uma branch específica antes da build**: agora é possível atualizar via fast-forward somente a branch escolhida (ex.: `Test`) diretamente na hora de selecionar a branch para buildar, sem fazer pull da `develop` ou da branch padrão e sem precisar trocar de branch no working tree.
- **Indicador de commits atrás/à frente por branch**: o seletor de branches do Hub e da tela de Build da Plataforma exibe quantos commits cada branch local está atrás (`↓N`) ou à frente (`↑N`) do remoto, com um botão **Pull** dedicado em cada linha.
- **Pull direto na tela de Build da Plataforma, Origem e Revisão**: botão rápido para atualizar somente a branch selecionada (recarregando a lista de commits automaticamente na tela **Origem**), além de aviso claro caso a branch local tenha divergido do remoto.
