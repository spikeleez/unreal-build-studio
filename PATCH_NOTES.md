## [v2.4.0] — Hub Centralizado, Overlays de Projeto, Build 1-Clique e Versionamento Inteligente

### Novidades

- **Navegação centralizada por cima do Hub (zero duplicação)**: clicar em **Configurar projeto** no menu **`···`** abre uma janela overlay de tamanho padronizado com scroll interno e transições suaves entre abas diretamente sobre o Hub (fechamento imediato por `ESC` ou `×`), eliminando abas repetidas e menus espalhados.
  - **Info da Build**: resume a última build (versão, duração, tamanho, commit, Steam BuildID), pré-voo do pipeline e exportação/importação portátil.
  - **Build & Unreal**: unifica presets por plataforma (`Win64`, `Android`, `Linux`), workflow do disparo direto (`Build + Steam` ou `Somente Build Local`), estrutura de saída/ZIP e bloco retrátil de **Mapas e Flags UAT**.
  - **Git & GitHub**: centraliza conexão do repositório, `Fetch / Pull`, branch/commit fixo, Git Worktree, LFS, tags automáticas e referência única ao Token PAT Global DPAPI.
  - **Steam & Depots**: unifica AppID, Branch Steam (*Set Live*), lista interativa de Depots, prévia do `.vdf`, Steam Guard e credenciais DPAPI em um único painel.
- **Compilação C++ (Editor) automática e sob demanda**:
  - Opção dedicada **Compilar C++ (Editor)** no menu **`···`** de cada projeto para atualizar módulos C++ via `Build.bat` sem precisar abrir Visual Studio ou Rider.
  - Ativado por padrão ao clicar no ícone do **Unreal Editor** no Hub: detecta automaticamente quando há código C++ mais recente que os binários do Editor, compila exibindo a barra de progresso ao vivo logo abaixo do card do projeto e abre a Unreal automaticamente ao concluir (configurável em *Configurações → Ambiente & C++*).
- **Detecção automática de Engines e Projetos (.uproject)**: clicar em **Detectar no PC** (ou na primeira abertura do aplicativo) escaneia instalações da Unreal Engine e projetos `.uproject` do computador, exibindo um popup interativo para escolher quais adicionar ao Hub em lote — além de eliminar botões duplicados de *Adicionar Engine / Adicionar Jogo* na barra inferior do Hub.
- **Disparo de build em 1 clique direto no Hub**: clicar nos ícones **Windows**, **Android** ou **Linux** no card do projeto inicia a build imediatamente com o preset configurado, exibindo uma **barra de progresso ao vivo direto no card** com atalhos rápidos para **Ver Console** e **Cancelar**.
- **Versionamento Inteligente & Portabilidade em Equipe (`versionLedger`)**:
  - Calcula automaticamente a próxima versão e o próximo número de build a partir da última build válida do histórico, com modos **Auto Patch (`+0.0.1`)**, **Auto Minor (`+0.1.0`)**, **Auto Major (`+1.0.0`)**, **Só Build #** ou **Manual**, e opção para ignorar builds com falha/canceladas na sequência.
  - Ao exportar o perfil (`.json`) ou salvar o padrão no repositório (`unreal-build.config.json`), a âncora da última build (`versionLedger`) vai gravada junto. Quando outra pessoa importar o perfil, o aplicativo reconcilia automaticamente `max(local, importado) + 1` para continuar a sequência sem colisões.
- **Configurações redesenhadas, Densidade de Layout, Fonte Inter/PC e Paletas Expressivas (`Light` / `Dark` / `Black`)**:
  - Tela de Configurações reorganizada com **barra vertical fixa de categorias** e busca integrada (*Visão Geral*, *Aparência & Cores*, *Geral & Interface*, *Ambiente & C++*, *Integrações & Cofre*, *Notificações & Som*, *Bandeja & Janela*, *MCP & IA* e *Atualizações*).
  - **Fonte padrão `Inter`** em todo o aplicativo com seletor para escolher qualquer fonte instalada no Windows, além de novo padrão de fábrica otimizado (**Compacto**, **Escala 100%** e **Texto Grande**).
  - **Paletas multi-tom expressivas e brilho ambiente no topo da janela**: as 8 paletas agora aplicam gradientes ricos nos botões, abas, partículas e em um halo luminoso no topo da janela que desaparece suavemente ao iniciar uma build e retorna quando ela termina.
  - Novo ajuste de **Espaçamento & Densidade** (**Compacto**, **Elegante** e **Espaçoso**) que adapta margens, paddings, espaçamento de cards e altura dos controles em todo o aplicativo.
  - Temas renomeados para **Light**, **Dark** e **Black**, e cabeçalho da barra lateral expandida rebalanceado com identidade do Studio e versão.
