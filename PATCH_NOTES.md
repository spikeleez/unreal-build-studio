## [v2.4.0] — Hub Centralizado, Overlays de Projeto, Build 1-Clique e Versionamento Inteligente

### Novidades

- **Navegação centralizada por cima do Hub (zero duplicação)**: todas as configurações de um projeto agora abrem em uma janela overlay moderna diretamente sobre o Hub pelo menu **`···`** (com fechamento imediato por `ESC` ou `×`), eliminando abas repetidas e menus espalhados.
  - **Info da Build**: resume a última build (versão, duração, tamanho, commit, Steam BuildID), pré-voo do pipeline e exportação/importação portátil.
  - **Build & Unreal**: unifica presets por plataforma (`Win64`, `Android`, `Linux`), workflow do disparo direto (`Build + Steam` ou `Somente Build Local`), estrutura de saída/ZIP e bloco retrátil de **Mapas e Flags UAT**.
  - **Git & GitHub**: centraliza conexão do repositório, `Fetch / Pull`, branch/commit fixo, Git Worktree, LFS, tags automáticas e referência única ao Token PAT Global DPAPI.
  - **Steam & Depots**: unifica AppID, Branch Steam (*Set Live*), lista interativa de Depots, prévia do `.vdf`, Steam Guard e credenciais DPAPI em um único painel.
- **Disparo de build em 1 clique direto no Hub**: clicar nos ícones **Windows**, **Android** ou **Linux** no card do projeto inicia a build imediatamente com o preset configurado, exibindo uma **barra de progresso ao vivo direto no card** com atalhos rápidos para **Ver Console** e **Cancelar**.
- **Versionamento Inteligente & Portabilidade em Equipe (`versionLedger`)**:
  - Calcula automaticamente a próxima versão e o próximo número de build a partir da última build válida do histórico, com modos **Auto Patch (`+0.0.1`)**, **Auto Minor (`+0.1.0`)**, **Auto Major (`+1.0.0`)**, **Só Build #** ou **Manual**, e opção para ignorar builds com falha/canceladas na sequência.
  - Ao exportar o perfil (`.json`) ou salvar o padrão no repositório (`unreal-build.config.json`), a âncora da última build (`versionLedger`) vai gravada junto. Quando outra pessoa importar o perfil, o aplicativo reconcilia automaticamente `max(local, importado) + 1` para continuar a sequência sem colisões.
- **Barra lateral mais direta & tema Blackout refinado**: barra lateral reduzida aos 4 itens globais essenciais (`Hub`, `Histórico de builds`, `Fila & agendamento`, `Notificações`) + `Configurações`, com o tema escuro puro renomeado para **Blackout** e tokens de contraste aprimorados.
