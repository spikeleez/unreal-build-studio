# Changelog — Unreal Build Studio

Todas as mudanças notáveis do **Unreal Build Studio** são documentadas neste arquivo em formato Markdown (`.md`) e lidas automaticamente pelo workflow de Release e pela janela de **Novidades da Versão (Patch Notes)** do aplicativo.

Seções marcadas como **Hotfix** são correções pequenas publicadas sem uma release grande (veja "Releases e Hotfixes" no README). Correções que ainda vão entrar no próximo hotfix ficam em `## [Hotfix pendente]`, logo abaixo desta linha, até rodar `npm run hotfix`.

---

## [v3.2.3] — Hotfix · Build de outra branch sem duplicar o projeto

### Correções

- **Sem cópia do projeto sobrando no PC**: gerar uma branch que não está aberta agora usa uma cópia temporária, apagada sozinha quando a build termina, falha ou é cancelada.
- **Assets sem duplicar**: em projetos com Git LFS, a cópia aproveita os arquivos que o repositório já tem no disco, então fica pronta rápido e quase não ocupa espaço.
- **Limpeza das cópias antigas**: ao abrir, o app apaga as cópias que as versões anteriores deixaram e mostra quanto espaço voltou. Uma cópia que pode ter alterações suas não é apagada nem usada por cima.
- **Manter a cópia entre builds**: opção nova em **Opções de Git › Avançado** para projetos com muito C++, em que compilar só o que mudou vale mais que o espaço.
- **Pull sem pergunta na tela**: o pull antes da build virou uma seta pequena ao lado da branch escolhida, e também está em **Opções de Git**.

---

## [v3.2.2] — Hotfix · Ajustes mais fluidos e tudo de aparência junto

### Correções

- **Ajustes sem travadas**: abrir e fechar uma seção agora é um movimento só e contínuo, também nas seções grandes. A janela fica parada no lugar enquanto o conteúdo abre, e a tela acompanha a seção até ela aparecer inteira.
- **Opções que aparecem ao ligar algo**, como as das partículas, dos avisos e dos assistentes de IA, abrem do mesmo jeito em vez de surgirem de uma vez.
- **Aparência**: a seção **Tamanho, fonte e animações** mudou de nome e agora também tem as **Partículas no fundo**.

---

## [v3.2.1] — Hotfix · Partículas novas e conteúdo do pacote do plugin

### Correções

- **Partículas novas no fundo**: traços que se afastam do mouse, formam ondas conforme o movimento e voltam para o lugar. Somem com o mouse parado e não passam por cima dos textos.
- **Desligadas por padrão**: ligue em **Ajustes › Partículas no fundo**.
- **Do seu jeito**: cor única ou RGB, que muda sozinha, opacidade, espaçamento, tamanho, quatro animações e a força e a velocidade das ondas, com uma prévia ao vivo. **Restaurar padrão** desfaz tudo em um clique.
- **Conteúdo do pacote à vista**: o card do plugin mostra se o pacote sai pronto para usar ou só com o código-fonte, e um clique troca. A janela de adicionar plugin tem a mesma escolha.

---

## [v3.2.0] — Build de plugins

### Novidades

- **Plugins no Hub**: uma seção nova, separada das engines, com um card para cada plugin da Unreal. O ícone do plugin ocupa a lateral do card, ampliado sem perder a nitidez, ou dá lugar a uma peça de quebra-cabeça quando ele ainda está com o ícone padrão.
- **Adicionar em poucos cliques**: em **Adicionar › Plugin**, o app mostra os plugins dos projetos deste PC. Cada um aparece uma vez, mesmo com cópias em vários projetos, e você escolhe de qual projeto usar. Também dá para apontar o arquivo `.uplugin`.
- **Um plugin, várias versões da Unreal**: o botão **Empacotar** pergunta a versão e gera um pacote para cada uma. Depois, um clique repete a última escolha. Só aparecem as engines instaladas pelo Epic Games Launcher.
- **Opções do pacote**: plataformas, pronto para usar ou só o código-fonte (como a Fab pede), conferência dos includes, pasta de destino e `.zip`.
- **Plugins que dependem de outros do projeto** são empacotados a partir da Unreal 5.8.
- **Mesma fila das builds**: progresso no card, cancelar, tentar de novo, log e histórico em **Atividade**.

---

## [v3.1.3] — Hotfix · Ícone novo

### Correções

- **Ícone laranja**: o ícone do app agora usa o mesmo laranja do visual novo, na janela, na barra de tarefas, na bandeja, no instalador e na abertura.

---

## [v3.1.2] — Hotfix · Visual novo e um botão só no card

### Correções

- **Um botão só no card**: ele mostra e repete a última ação usada no projeto. A seta abre o menu com **Build**, **Build + Steam**, **Só Steam** e as suas listas de builds, e um clique em um item já roda.
- **Opções de cada ação no menu**: o ícone ao lado do item muda plataforma, configuração, branch da Steam e depots, ou abre a edição da lista.
- **Card mais espaçoso e discreto**: mais respiro em volta das informações, e o resultado da última build fica na mesma linha do botão.
- **Sem "Abrir pasta" no card**: a pasta da build costuma ser temporária e já ter sido apagada. Em **Atividade**, o botão só aparece quando a pasta ainda está no disco.
- **Cards na largura da janela**: o Hub ocupa a janela inteira, com a mesma margem dos dois lados em qualquer tamanho.
- **Visual novo, com cores chapadas**: sem gradientes nem brilhos, e a janela não muda mais de cor durante a build. O fundo, os cards e os menus usam tons neutros, e a cor aparece só na ação principal, no progresso e nos links.
- **Imagem do projeto sem moldura**: ela ocupa a lateral do card e some aos poucos na horizontal.
- **Partículas novas no fundo**: discretas, vagam sozinhas e orbitam o mouse. Clique para espalhar e segure para juntar. Dá para desligar em **Ajustes**.
- **Botões e campos sem borda**: só a cor de fundo desenha cada um, em todas as janelas.
- **Só dois temas, Escuro e Claro**: o tema Preto e a escolha de cor do app saíram. Quem usava o Preto passa para o Escuro.
- **Seleções iguais em todo o app**: passar o mouse e selecionar têm sempre a mesma cor, e a linha da engine fica do tamanho dos cards.
- **Animações discretas**: as janelas abrem com um leve esmaecer. Saíram os saltos, os aumentos de tamanho e os efeitos ao passar o mouse.
- **Buscar atualização na barra de cima**: um clique procura uma versão nova, e o botão fica verde quando ela existe.

---

## [v3.1.1] — Hotfix · Card do projeto mais compacto

### Correções

- **Card do projeto mais baixo**: nome, branch, versão, Steam e destino ficam na mesma linha, e todos os botões de build cabem em uma linha só. Se a janela for estreita, eles quebram de linha.
- **Várias builds em um botão só**: ele roda a última lista usada, e a seta mostra todas as listas para rodar, editar ou criar outra.
- **Build + Steam** e **Só Steam** mostram a branch da Steam no botão só quando ela é diferente da que já aparece no card.

---

## [v3.1.0] — Hub mais fácil de organizar

### Novidades

- **Organizar**, ao lado de **Adicionar**: remova vários projetos e engines de uma vez em uma lista compacta, verifique os projetos, recolha tudo e recarregue. Funciona mesmo quando nenhum projeto tem engine.
- **Recolher engines**: clique no nome da engine para esconder os projetos dela. O app lembra da escolha.
- **Apagar todos os dados**: em **Ajustes › Dados do app**, deixa o app como recém-instalado. Seus projetos, engines e builds continuam no disco.

### Melhorias

- **Fundo com mais cor**: o brilho do fundo agora cobre a janela inteira, não só o topo, e cada cor do app ganhou uma segunda cor de contraste.
- **Detectar no PC** separa engines, projetos e projetos sem engine. O que já está no Hub aparece marcado e não pode ser escolhido. Ao escolher um projeto, a engine dele vem junto.
- Projetos sem engine dizem no card o que falta. Se a engine está no PC mas fora do Hub, um botão a adiciona.
- Projetos guardados dentro da pasta de uma engine compilada são encontrados e ligados a ela.
- Remover vários projetos ficou mais rápido: é uma operação só, e o Hub não lê os outros projetos de novo.

---

## [v3.0.0] — Tudo em uma tela só

### Novidades

- **O app inteiro agora é o Hub**: uma janela só, sem abas laterais nem telas dentro de telas. Cada projeto tem os próprios botões, e o resto abre por cima do Hub, um de cada vez.
- **Build, Build + Steam e Só Steam**: três botões no card do projeto, um clique cada. A seta ao lado muda plataforma, configuração, branch da Steam e depots, e o app lembra da escolha.
- **Várias builds em um clique**: monte a lista uma vez (por exemplo, Shipping para a `default` e Development para a `rebirth`) e rode tudo com um botão. Se uma falhar, as outras continuam.
- **Só Steam com qualquer build pronta**: escolha uma versão do histórico, do Google Drive, de uma pasta ou de um .zip. Não precisa descompactar nem procurar a pasta certa.
- **Steam Guard uma vez só**: a conta é conectada uma vez e os envios seguintes usam a sessão salva. Se ela vencer, o envio pede uma única aprovação e continua. Um projeto pode usar a conta já conectada em outro.
- **Build de qualquer branch sem entrar nela**: a branch aberta na sua pasta e o que você ainda não commitou ficam como estão. A pergunta "Fazer pull antes da build?" aparece no mesmo lugar onde você escolhe a branch.
- **Próxima versão pelo time inteiro**: com o Google Drive conectado, o número sugerido considera as builds de todos, mesmo com o projeto do seu PC desatualizado. Duas pessoas gerando ao mesmo tempo recebem números diferentes.
- **A mesma versão de novo**: gere a mesma versão em outra configuração, ou digite a versão que quiser, direto no card.
- **Branch `default` da Steam**: o envio normal não pode publicar nela. Com a chave de publicação do Steamworks, o app publica por você. Sem ela, o card avisa e abre a página certa.
- **Atividade**: fila, agendamentos e histórico em um painel ao lado dos projetos.

### Melhorias

- **Configurar projeto** só tem opções da Unreal. Steam, Git, destino das builds, notificações e agendamento abrem cada um no seu lugar, pelo card ou pelo menu (···).
- **Ajustes** em uma tela só, com tema e cor à vista e o resto recolhido.
- **Tentar de novo** continua da etapa que falhou. Se a build ficou pronta e só faltou o Drive ou a Steam, ela não é compilada outra vez.
- O card mostra a fila, a etapa atual e o resultado, com um atalho para o que falta fazer.
- Aviso quando a conta do envio é a mesma aberta no Steam do PC. A Valve só aceita um login por conta, então use uma conta só para builds.
- Projetos encontrados no PC aparecem como uma sugestão no Hub, sem abrir janela sozinhos.
- Projetos que geravam várias configurações de uma vez ganham um botão pronto com elas.
- MCP: as ferramentas de build aceitam as listas salvas e builds já prontas.

### Correções

- A limpeza automática de disco compara builds do mesmo tipo: uma Shipping nova não apaga mais a Development.
- Uma pasta escolhida à mão para enviar à Steam nunca é apagada pela limpeza automática.
- Uma build que falha antes de gerar o pacote devolve o número da versão.
- Projetos no modo de versão manual geravam sempre o mesmo número.

### Bom saber

- A primeira build de uma branch que não está aberta demora mais e ocupa mais disco, porque o app cria uma cópia do projeto só para builds. As próximas reaproveitam essa cópia. O tamanho aparece em **Git**, no menu do projeto, onde dá para apagá-la.
- Sem internet a build continua funcionando, e o app avisa depois se o número da versão se repetiu.

---

## [v2.7.3] — Hotfix · Envio para a Steam na branch default

### Correções

- **Envio com a branch `default` não falha mais**: a Steam não deixa ativar a `default` pelo upload e recusava a build inteira no final (*Failed to commit build*). Agora a build sobe sem ativar nenhuma branch, e o app avisa nas configurações, nas verificações e no log que ela precisa ser colocada na `default` pela página de builds do Steamworks, com o link.
- **Pasta certa ao enviar uma build pronta**: ao escolher a pasta de um zip extraído, que costuma ficar dentro de outra com o mesmo nome, o app encontra sozinho a pasta da plataforma (`Windows`). Antes ele enviava a pasta de fora, e o executável ia para o lugar errado na Steam. Se não houver nenhum `.exe` na raiz do que será enviado, as verificações avisam.
- **Branch mostrada do jeito certo**: sem branch configurada, a tela de Build, a bandeja e as notificações diziam que a build ia para a `default`. Agora dizem que ela só é enviada, sem ativar branch.

---

## [v2.7.2] — Hotfix · Uma versão por build com várias configurações

### Correções

- **Várias configurações na mesma versão**: uma build com Shipping + Development gerava uma versão para cada configuração (por exemplo, `0.1.0.21` e `0.1.0.22`), em pastas separadas. Agora todas as configurações da mesma build usam a versão com que ela começou e ficam na mesma pasta, no disco e no Google Drive, e o número só avança uma vez. Vale também para builds da fila e dos agendamentos, mesmo se uma das configurações falhar ou o app for reiniciado no meio.

---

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

---

## [v2.7.0] — Página do projeto

### Novidades

- **Página do projeto**: clicar em um projeto no Hub abre uma página única com as abas **Visão geral**, **Build**, **Unreal**, **Git**, **Steam**, **Versionamento** e **Exportar**. As configurações detalhadas ficam como sub-abas da mesma seção (por exemplo, Steam › Essencial, Conta e destino, Depots), então cada configuração tem um lugar só.
- **Botão de Build com modo visível**: o cabeçalho do projeto mostra *Build + Steam* ou *Só build* e, pela seta, deixa escolher entre **Build + enviar pra Steam**, **Só build** e **Só enviar pra Steam**. A escolha é a mesma no Hub e na aba Build.
- **Branch sempre à mão**: a branch da build (com troca e pull) aparece no cabeçalho de todas as abas do projeto.
- A página reabre na última aba usada, e cada seção lembra a sub-aba que estava aberta.

### Removido

- O painel flutuante do projeto (modal com Info, Build, Git, Steam e Versionamento), que duplicava as telas de configuração.
- As abas de etapas (01 Origem, 02 Versão...) dentro das telas de Git e Versionamento.

## [v2.6.3] — Hotfix · Projetos duplicados, engines Source, menus com scroll e uploads

### Correções

- **Projetos duplicados no Hub**: adicionar vários projetos de uma vez pela detecção automática usava uma lista desatualizada, sobrescrevendo o perfil anterior ou deixando projetos fora da tela (que depois eram adicionados de novo e apareciam duplicados). Também foi corrigido o salvamento automático pendente que recriava um projeto recém removido e a troca rápida entre projetos que descartava uma alteração ainda não salva.
- **Projetos de Unreal Engine compilada da Source**: na detecção automática esses projetos agora vêm desmarcados e identificados como *Source · sem engine específica*. Projetos sem engine resolvida aparecem no Hub na seção **Sem engine específica**, onde você vincula a engine certa, e a build não usa mais outra engine instalada por engano.
- **Menus e listas com muitos projetos**: menus (···), troca de branch, seletor de configurações e listas suspensas não são mais cortados pelo scroll; eles abrem para cima quando não há espaço e rolam por dentro. Os modais de detecção, adicionar engine e adicionar projeto mantêm os botões fixos no rodapé.
- **Remover projeto pede confirmação** e não apaga mais o perfil com um clique acidental. A ordem dos projetos no Hub ficou estável (não pula mais para o topo ao salvar).
- **Build com várias configurações enviava todas para a Steam**: com Shipping + Development selecionados, a última configuração da fila sobrescrevia a branch da Steam. Agora apenas uma configuração faz o upload (Shipping, ou a primeira selecionada); as demais só compilam, compactam e enviam para a nuvem.
- **Link do Google Drive ausente nas notificações**: perfis importados ou carregados do `unreal-build.config.json` (que não levam a conta do Google de outro PC) e destinos na raiz do Meu Drive pulavam o envio para o Google Drive sem avisar. Agora o envio usa a conta conectada no PC e a pré-verificação avisa quando nenhuma conta está disponível.
- **Importação de perfis**: atualizar um projeto existente por importação mantém os caminhos locais da Steam (ContentRoot, saída e content server de cada depot); caminhos de outro PC que não existem nesta máquina são descartados. Readicionar um projeto que já está no Hub não sobrescreve mais seus templates de notificação e configurações locais com o arquivo do repositório.
- **Telas lembram o estado**: ao sair e voltar, o Histórico mantém busca e filtros, a tela de Build mantém o workflow escolhido em cada projeto, Configurações volta na mesma categoria e o painel do projeto reabre na última aba usada.
- **Modo de build visível no Hub**: o rótulo ao lado dos botões Windows/Android/Linux agora diz *Build + Steam* ou *Só build*, e clicar nele abre a tela de Build do projeto, onde dá para escolher só compilar ou só enviar para a Steam.
- **Detalhes da build sem histórico** não abrem mais uma tela em branco.

---

## [v2.6.1] — Hotfix · Atualização e reparo automático de submódulos Git

### Correções

- **Submódulos atualizados automaticamente em trocas de branch, pulls e restauração pós-build**: além do passo Git da pipeline, trocar de branch no Hub/Origem (`git checkout`), fazer pull de branch (`git pull`) e restaurar a branch anterior ao final da build agora sincronizam e atualizam automaticamente todos os submódulos (`git submodule sync --recursive` + `update --init --recursive`), evitando plugins presos em commits de outra branch.
- **Resolução automática de problemas em submódulos**: quando o `submodule update` falha ou deixa submódulos desalinhados, o app agora diagnostica e corrige automaticamente conflitos e estados quebrados — limpa arquivos locais/não rastreados conflitantes no submódulo, aborta merges/rebases pendentes, remove pastas residuais sem `.git` ou ponteiros `.git` corrompidos preservando `.git/modules` íntegro, busca commits ausentes direto do remoto e faz fallback automático de URLs SSH (`git@github.com:`) para HTTPS usando o GitHub PAT configurado.
- **Fetch e checkout resilientes a submódulos + botão sob demanda**: `git fetch` usa `--no-recurse-submodules` para que uma URL antiga de submódulo não quebre a sincronização do repositório principal, `checkout`/`pull` desativam `submodule.recurse` antes do realinhamento dedicado, worktrees isolados limpam submódulos removidos (`clean -ffd`), e repositórios com `.gitmodules` ganham o botão **Submódulos** (em *Git & GitHub* e *Origem*) para sincronizar e reparar submódulos em 1 clique.
- **Nomes completos de branches longas visíveis no seletor**: o popover de troca de branches ficou mais largo (`460px` responsivo) e agora quebra o nome de branches longas em vez de cortar com reticências, além de aumentar a largura máxima e exibir o nome completo no tooltip dos botões de branch no Hub e na tela de Build da Plataforma.
- **Janela em primeiro plano automático ao entrar na etapa Steam / Steam Guard**: assim que a pipeline chega na etapa da Steam, o aplicativo sai da bandeja/minimizado, fecha overlays abertos, navega para o acompanhamento da etapa e toma a frente de qualquer outra janela no Windows; quando o Steam Guard é solicitado, a janela permanece fixada no topo (*Always on Top*) até a confirmação ser concluída ou cancelada.

---

## [v2.6.0] — Builds Multi-Configuração em Fila (Development, Shipping, DebugGame, Test)

### Novidades

- **Seletor multi-configuração com checkboxes (`BuildConfigMultiSelect`)**: agora é possível selecionar 1 ou mais configurações da Unreal (**Shipping**, **Development**, **DebugGame**, **Test**) direto no dropdown de *Configuração* em *Build & Unreal* e na tela de plataforma. A seleção é salva automaticamente no perfil, no `unreal-build.config.json` e na exportação `.json`.
- **Execução automática em fila para múltiplas configurações**: ao iniciar uma build (pelo Hub 1-clique, pelo Overlay, pela tela de plataforma ou pela Fila/Agendamentos) com 2 ou mais configurações marcadas, o app enfileira todas em sequência — a primeira inicia imediatamente e as seguintes rodam automaticamente na fila, respeitando pausa, cancelamento e *parar ao falhar*.
- **Pastas e arquivos `.zip` separados por configuração**: quando mais de uma configuração está selecionada e o padrão de saída não contém `{Config}`, o app adiciona automaticamente o sufixo da configuração (ex.: `EggSmashGame_Shipping.zip` e `EggSmashGame_Development.zip`), garantindo compactação individual sem sobrescrever nada — inclusive em uploads para o Google Drive e com retenção de disco isolada por configuração.
- **Prévia ao vivo multi-configuração**: a árvore de saída exibe lado a lado cada arquivo `.zip` / pasta que será gerado para todas as configurações selecionadas.

---

## [v2.5.3] — Hotfix · Saída de Build Simplificada, Somente .zip e Google Drive

### Correções

- **Modo somente `.zip` por padrão ao compactar**: ao ativar a compactação em `.zip`, a pasta descompactada da build agora é removida automaticamente ao final da pipeline (após compactação, cópias, nuvem e upload na Steam), mantendo apenas o `.zip` em disco para economizar espaço — configurável por perfil e salvo no `unreal-build.config.json` e na exportação `.json`.
- **Subpastas organizadoras respeitadas no Google Drive**: ao enviar para o Google Drive (incluindo Drives Compartilhados), o app agora cria/reutiliza exatamente a hierarquia de subpastas configurada na saída da build (ex.: `18-12-2026-Win64-v0.1.0-dev/MeuJogo.zip`) e respeita o padrão de nome do `.zip`.
- **Seção de Saída da Build (Output) redesenhada e Fluxo da Build em dropdown**: a prévia ao vivo da árvore de saída agora fica sempre visível, mostra o destino real (Google Drive ou PC local) e reflete se restará somente o `.zip`, sem campos duplicados; o seletor de fluxo (`Build + Steam` / `Somente Build`) passou para um dropdown compacto ao lado de *Configuração*, *Target Unreal* e *Variante de Config*, e o `accountId` local do Google Drive não é mais salvo no `unreal-build.config.json`.
- **Caminho (breadcrumb) da pasta selecionada no Google Drive preservado ao reabrir**: corrigido o bug em que fechar e reabrir a janela resetava a trilha de pastas para a raiz do Drive mesmo listando o conteúdo da subpasta correta. A trilha completa agora é salva no perfil e reconstruída automaticamente via API do Google Drive para perfis já salvos.

---

## [v2.5.2] — Hotfix · Upload na Steam com Staging Temporário do Google Drive

### Correções

- **Limpeza local adiada para o fim da pipeline (Google Drive + Steam)**: corrigido o erro `ContentRoot do Depot ... não existe: ''` quando o perfil usa upload direto para o Google Drive com limpeza local automática junto com o upload para a Steam. A pasta temporária da build agora só é removida após o SteamPipe Upload, os hooks de sucesso e o cálculo de tamanho no histórico concluírem.
- **Preservação da build em falhas na Steam**: caso o upload para a Steam falhe após o envio para a nuvem, a pasta da build permanece em disco para permitir usar **Repetir somente upload** sem recompilar.

---

## [v2.5.1] — Hotfix · Indicador de atualização em tempo real na barra de título

### Correções

- **Indicador discreto de atualização no canto superior direito (estilo Discord)**: quando uma nova versão ou hotfix é publicado enquanto o app está aberto (verificação automática a cada 5 minutos e ao reabrir da bandeja), uma seta verde para baixo (`↓`) aparece discretamente na barra de título ao lado dos controles da janela e permanece visível até você atualizar.
- **Popup compacto de confirmação de atualização**: clicar na seta verde abre um popup objetivo para **Atualizar agora** (baixa, instala, reinicia e abre automaticamente com as novidades da versão) ou **Deixar para depois** (fecha o popup mantendo a seta verde sempre acessível no canto superior direito).

---

## [v2.5.0] — Upload Nativo para Google Drive (Shared Drives), Staging Temporário e Importação Guiada de Perfis

### Novidades

- **Nova aba Nuvem (Google Drive & Drives Compartilhados com 0 GB pessoal)**:
  - Upload direto para a **Google Drive API v3** sem precisar instalar o *Google Drive for Desktop* no PC, com envio resumível em chunks de 8 MiB e barra de progresso em tempo real.
  - Suporte completo a **3 fluxos para não gastar a cota pessoal**: **Gmail pessoal via OAuth 2.0 PKCE + Drive Compartilhado (Shared Drive)** do Google Workspace da empresa, **Service Account (`.json` com assinatura JWT RS256)** sem login individual, ou **Conta Google dedicada da empresa**.
  - Todas as credenciais (refresh tokens e chaves privadas RSA) ficam criptografadas no **Cofre DPAPI do Windows** e nunca são exportadas nos perfis.
- **Destino de saída em abas no Overlay (`Manual (PC)` | `Google Drive`)**:
  - Seletor direto em *Build & Unreal* para escolher a conta conectada, o Drive Compartilhado (com destaque verde **Cota da empresa · 0 GB pessoal**) e navegar/criar pastas remotas (`+ Nova pasta`) ao vivo.
  - **Staging temporário automático (`%TEMP%\UnrealBuildStudio\CloudStaging`)**: ao ativar a limpeza local após o upload (padrão no modo Google Drive), o aplicativo gerencia automaticamente uma pasta temporária segura no Windows, envia o `.zip` ao Google Drive, gera o link compartilhável automaticamente para os **Webhooks (Discord / Slack)** e apaga os arquivos locais ao concluir — sem exigir configuração de caminho local.
- **Assistente Inteligente de Importação de Perfis (`.json`)**:
  - Novo botão **Importar Perfil** direto no topo do Hub (além do menu `···` e *Info da Build*) que abre uma tela de revisão antes de salvar qualquer alteração.
  - Preenche automaticamente tudo o que existe no PC da pessoa (vincula a projetos já cadastrados no Hub ou localiza o `.uproject` no disco, casa a Unreal Engine instalada, conecta automaticamente à conta Google Drive local, ativa o staging temporário e reconcilia o versionamento inteligente sem colisões).
  - Mostra claramente o que já está pronto, o que foi omitido por segurança e oferece **campos diretos na mesma tela** (`.uproject`, conta Google Drive, login Steam, URLs de Webhooks e GitHub PAT opcional) para salvar direto no perfil e no Cofre DPAPI sem precisar navegar por várias abas.

---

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

---

## [v2.3.1] — Hotfix · Pull isolado de branch específica

### Correções

- **Pull isolado de uma branch específica antes da build**: agora é possível atualizar via fast-forward somente a branch escolhida (ex.: `Test`) diretamente na hora de selecionar a branch para buildar, sem fazer pull da `develop` ou da branch padrão e sem precisar trocar de branch no working tree.
- **Indicador de commits atrás/à frente por branch**: o seletor de branches do Hub e da tela de Build da Plataforma exibe quantos commits cada branch local está atrás (`↓N`) ou à frente (`↑N`) do remoto, com um botão **Pull** dedicado em cada linha.
- **Pull direto na tela de Build da Plataforma, Origem e Revisão**: botão rápido para atualizar somente a branch selecionada (recarregando a lista de commits automaticamente na tela **Origem**), além de aviso claro caso a branch local tenha divergido do remoto.

---

## [v2.3.0] — Webhooks Personalizáveis, Preview ao Vivo e Links Automáticos na Nuvem

### Novidades

- **Links automáticos para pastas na nuvem nos webhooks**: quando a build (a pasta principal, o `.zip` ou um destino de armazenamento configurado) é salva no **Google Drive**, **Dropbox** ou **OneDrive**, a notificação de conclusão passa a incluir automaticamente o link clicável direto para a pasta dos arquivos na nuvem.
  - Pastas locais do computador nunca têm o caminho real exposto na mensagem.
  - Suporte nativo ao Google Drive for Desktop via metadados do DriveFS, Dropbox (`info.json`), OneDrive/SharePoint e campo opcional de link manual para serviços externos ou pastas compartilhadas específicas.
- **Personalização de mensagens de webhook com chaves (`{...}`)**: além de manter o card rico como padrão, agora é possível escolher quais campos aparecem no card ou editar título, corpo em Markdown e rodapé usando chaves inseríveis com um clique (`{project}`, `{version}`, `{build}`, `{branch}`, `{duration}`, `{steamBuildId}`, `{cloudLink}`, `{releaseNotes}` e mais).
  - Blocos condicionais como `{#cloud}...{/cloud}`, `{#releaseNotes}...{/releaseNotes}` e `{#steam}...{/steam}` só são exibidos quando há dados disponíveis, evitando linhas vazias.
  - Presets prontos para aplicar em um clique (**Card padrão**, **Compacto com nuvem** e **Playtest / QA**).
- **Preview em tempo real e envio de teste fiel ao canal**: visualize na própria tela de Notificações como a mensagem vai aparecer no Discord, Slack ou JSON genérico para cada evento (**Concluída**, **Iniciada**, **Falha**, **Cancelada** e **Teste**), com status da detecção de nuvem, botão para testar o link e envio de teste usando exatamente o evento selecionado no preview.

---

## [v2.2.1] — Hotfix · Build sem atualizar a branch

### Correções

- **Build de branch antiga sem pull**: a revisão da build ganhou a opção **"Atualizar a branch com o remoto (pull) antes da build"**. Desmarcada, a build usa a branch exatamente como está na sua máquina, só para essa execução, sem mudar o perfil. Serve para testar uma branch de feature antiga antes de mergear na master.
- O **"Pull fast-forward antes da build"** do perfil agora também vale no modo **Git Worktree isolada**: desmarcado, a worktree usa a branch local em vez da versão do remoto.
- Quando o pull é pulado, o log avisa quantos commits a branch local está atrás ou à frente do remoto.
- Quando a branch local divergiu do remoto, o erro agora explica o que aconteceu e como buildar sem atualizar, em vez de mostrar só a saída do Git.
- Pelo MCP, o override `gitPull: false` faz o mesmo numa execução pedida por um agente.

---

## [v2.2.0] — Integração com IA (MCP), Destinos de Armazenamento e Canais

### Novidades

- **Servidor MCP**: Claude, Codex, Cursor, Gemini, VS Code e outros clientes MCP agora podem consultar e configurar o app. Ligue em **Configurações > MCP**. O guia está em `docs/mcp/USO-MCP.md`.
  - **Leitura**: ambiente, projetos, perfis, histórico e logs, saídas e uso de disco, Variants, fila e agendamentos.
  - **Perfis**: criar, editar, duplicar, importar e exportar. Toda edição pode ser desfeita.
  - **Builds**: iniciar, acompanhar com progresso, cancelar, pré-voo e prévia dos comandos. Fila e agendamentos também.
  - **Saídas**: presets de organização, prévia do layout e limpeza de builds antigas.
  - **Config Variants**: criar Variants e alterar chaves `[Seção] Chave=Valor` direto pelo MCP, sempre dentro de `Build/Variants` e mantendo a codificação do `.ini`.
  - **Diagnóstico**: comparação entre duas builds, com tempo por estágio, tamanho e avisos novos.
  - **Prompts prontos**: configurar projeto novo, otimizar builds, organizar saídas, preparar release na Steam e auditar perfis.
- **Segurança do MCP**:
  - Builds, uploads para a Steam, agendamentos, exclusões e mudanças nas configurações globais pedem aprovação numa janela do app.
  - Builds locais podem ficar com "Sempre permitir" por perfil, e dá para revogar depois. Steam e nuvem pedem confirmação sempre.
  - Senhas, tokens e URLs de webhook nunca são enviados. Tudo que o modelo chama fica no log de atividade.
- **Configurar clientes MCP automaticamente**: o app detecta Claude Desktop, Cursor, Gemini CLI, Codex e VS Code e grava a configuração com um clique. Ele mostra antes o que vai mudar e guarda uma cópia do arquivo anterior.
- **Destinos de armazenamento**: cadastre outros discos e pastas do Dropbox, Google Drive ou OneDrive (detectadas automaticamente) e escolha no perfil para onde copiar cada build.
  - A cópia repete o layout de pastas da saída.
  - Cada destino tem a própria retenção e filtro de canais.
  - Uma falha na cópia vira aviso e não derruba a build.
- **Canais e novos tokens de saída**:
  - O perfil ganha um canal (`steam`, `internal`, `qa`, `release`, editáveis em Configurações), com os tokens `{Channel}`, `{SteamBranch}` e `{Target}`.
  - Presets prontos de organização de pastas.
- **Token `{Stage}`**: o estágio da versão (`dev`, `alpha`, `beta`, `rc.1`) agora é um token próprio. `{Version}` passou a ser só o número, então `v{Version}_{Config}` não vira mais `-dev-Development`.
  - Um token vazio leva junto o separador vizinho.
  - Perfis e configs de repositório existentes são migrados para manter os nomes de pasta atuais.

### Correções

- **Submódulos**: o pipeline sempre sincroniza e atualiza os submódulos quando o repositório tem `.gitmodules`. Se a atualização falhar, a build segue com um aviso no log. Um submódulo em outro commit não aborta mais a build nem entra no auto-stash.

---

## [v2.1.1] — Hotfix · Animações suaves

### Correções

- Os ícones de ferramentas do Hub (Explorer, Unreal, Rider, Visual Studio, Git Bash, GitHub) agora animam suavemente ao passar o mouse e ao clicar, sem borrar, cortar ou dar salto no fim.
- Trocar entre as tabs do projeto (Unreal & Build, Mapas, Git & Branch, Versionamento, Saída, Steam, Depots) não apaga mais a tela: o cabeçalho fica fixo e o conteúdo desliza para o lado com um crossfade, na direção da tab escolhida.
- As duas animações seguem a opção "Movimento e animações" em Aparência (Desligado e Sutil removem o deslocamento e a escala).

---

## [v2.1.0] — Hub de Projetos, Variants de Config, Aparência e Nova Bandeja

### Novidades

- **Hub de projetos**: nova Visão Geral com os projetos adicionados, capa, engine, branch e estado do Git de cada um, troca rápida de branch, atalhos para abrir no Unreal, na IDE, no Explorer e no **Git Bash**.
- **Tela de Build por plataforma**: escolha do workflow (**Build + Enviar para Steam**, **Somente Gerar Build** ou **Somente Enviar à Steam**) em um menu suspenso, opções avançadas na barra de ações e painel da Steam oculto quando o workflow é **Somente Gerar Build**.
- **Variants de config**: crie pastas em `Build/Variants/<Nome>/` com `.ini` parciais (por exemplo, só uma seção do `DefaultEngine.ini`) e selecione a Variant no perfil. A build aplica apenas as chaves listadas sobre as configs do projeto, roda o UAT e restaura os arquivos originais ao final, inclusive se a build falhar ou o app fechar no meio. Prévia do merge na tela do Unreal, Variant no histórico, variável `CONFIG_VARIANT` nos hooks e token `{Variant}` na estrutura de saída.
- **Config do projeto no repositório**: salve as configurações do perfil em `unreal-build.config.json` dentro do projeto, com presets por configuração (`Development`, `Shipping`...), e restaure o perfil a partir do arquivo do repositório. Ao adicionar um projeto que já tem esse arquivo, ele é carregado automaticamente.
- **Editor de estrutura de saída**: monte o padrão de pastas da build e do `.zip` com tokens e prévia ao vivo.
- **Aparência e acessibilidade**: escala da interface de 75% a 150% (`Ctrl` `+`/`-`/`0` ou `Ctrl` + roda do mouse), tamanho do texto (Pequeno, Padrão, Grande, Muito grande) e intensidade das animações (Desligado, Sutil, Padrão, Expressivo ou Seguir o Windows).
- **Tela de Aparência**: aura ambiente que reage ao estado da build, partículas opcionais, novas cores de destaque **Titânio** e **Rubi** (substituem Índigo e Ciano; perfis antigos são convertidos automaticamente) e tela de inicialização com progresso do carregamento.
- **Bandeja redesenhada**: card compacto com status, seletor de perfil, Pipeline, Somente Build e Enviar para a Steam, histórico e atalhos. As confirmações aparecem dentro da própria bandeja, ela continua aberta após iniciar uma build e pode ser fixada.
- **Janela principal lembra o tamanho**: o tamanho (e o estado maximizado) é salvo ao minimizar para a bandeja ou sair, ajustado ao monitor atual e a janela abre sempre centralizada, já na escala de interface escolhida.
- **Interface mais limpa**: cabeçalhos das telas mostram só o caminho de navegação na mesma posição em todas as telas, e a barra lateral rola em janelas baixas para manter Configurações e tema sempre acessíveis.

### Correções

- **Fila de builds**: um item não fica mais preso em "Executando" quando a build termina muito rápido.
- **Agendamentos**: agendamentos editados, desativados ou excluídos durante a verificação de novos commits não disparam mais builds com a configuração antiga.
- **Webhooks**: mensagens de erro de envio não exibem mais a URL do webhook (que contém o token).
- **Configurações antigas**: arquivos de configuração salvos antes das opções de aparência voltam a carregar normalmente, sem perder as preferências.
- Modais fecham com `Esc` e as Configurações rolam apenas a área interna ao abrir uma seção.

### Removido

- Tela de **Perfil do Usuário** e o modal de nome de perfil; projetos agora são adicionados pelo Hub.

---

## [v2.0.3] — Organização de Pastas, Branch no Agendamento e Correções de Interface

### Novidades

- **Organização automática das pastas de build**: escolha uma pasta raiz de saída na tela de **Saída, Disco & .zip** e ative o agrupamento automático por chaves `{}` (padrão `{Date}-{Platform}-v{Version}`), reunindo a pasta da build e o `.zip` dentro da mesma pasta de release.
- **Tokens e formatos flexíveis de saída**: configure `{Date}` em formatos como `DD-MM-AAAA` (`07-12-2026`), `{Platform}` (`Win64`, `PC` ou `Windows`), subpastas com `/`, tokens `{Day}`, `{Month}`, `{Year}`, `{Time}`, `{ProjectName}`, `{Config}`, `{Version}`, `{Build}`, `{Branch}`, `{ShortCommit}` e prévia ao vivo da estrutura de pastas antes da execução.
- **Limpeza inteligente na retenção**: além da pasta e do `.zip` antigos, a retenção remove pastas pai de organização que ficarem vazias após a limpeza.
- **Seleção de branch e personalização no agendamento**: selecione no editor de agendamentos qual **branch do GitHub/Git** deve ser compilada (com botão **Atualizar do GitHub** para carregar as branches do repositório) e personalize configuração Unreal (`Development`, `Shipping`, `DebugGame`, `Test`), modo de compilação/cook, compactação `.zip`, envio ao SteamPipe e branch Steam sem alterar o perfil salvo.
- **Refinamentos no agendamento**: opção **Somente se houver novos commits** em agendamentos por horário fixo e intervalo, atalhos rápidos de dias (`Todos os dias`, `Seg–Sex`, `Fim de semana`), estimativa da próxima execução, duplicação de agendamentos e proteção contra duplicatas na fila considerando os overrides configurados.

### Correções

- **Modal de agendamento em página rolada**: `ForgeModal` agora é renderizado via portal em `document.body` com rolagem contida (`overscroll-contain`), evitando que o modal fique preso ou cortado abaixo do cabeçalho quando `ElasticScrollArea` está rolada.
- **Overflow de badges e caminhos longos**: badges de status (como o espaço livre em caminhos extensos e atalhos do Google Drive) agora truncam com reticências dentro dos cards e exibem o caminho completo no hover (`title`).
- **Responsividade nas janelas de `1120×720` e `1280×720`**: revisão de grids, tabelas e quebras de texto em Histórico, Código & Versão, Visão Geral, Perfis, Steam & Depots, Mapas, Webhooks, Automações, Execução/Logs, Perfil do Usuário e Configurações, além de rolagem interna nos modais da bandeja.

---

## [v2.0.2] — Hotfix · Janela inicial

### Correções

- A janela principal agora abre sempre em **1280×720** e **centralizada** na tela, em vez de 1440×900 na posição escolhida pelo Windows.

---

## [v2.0.1] — Hotfix · Patch notes de hotfix

### Correções

- Primeira atualização de teste do canal de hotfix: o app agora reconhece hotfixes, mostra o selo **HOTFIX** nas Configurações e na janela de Patch Notes, e lista os hotfixes da versão instalada.
- O canal **Estável** passa a receber hotfixes automaticamente; o canal **Beta** fica reservado para pré-lançamentos.

---

## [v2.0.0] — Fila e Agendamentos, Webhooks, Hooks de Pipeline e Verificação Pré-voo

### Novidades

- **Fila de builds**: coloque vários perfis e ações em sequência, reordene, pause, retome e escolha se a fila deve parar quando uma build falhar. A fila é salva e volta pausada ao reabrir o app.
- **Agendamentos**: builds em horário fixo (com dias da semana), em intervalos de minutos ou **automaticamente a cada novo commit** na branch alvo. A origem de cada build (`Manual`, `Fila`, `Agendado`, `Novo commit`) aparece no histórico.
- **Notificações por webhook**: envie início, sucesso, falha e cancelamento para **Discord**, **Slack** ou **JSON genérico**, com versão, build, branch@commit, duração e Steam BuildID. As URLs ficam no cofre local e nunca são exportadas.
- **Verificação pré-voo**: antes de rodar, o app confere projeto, engine, espaço em disco, estado do Git, SDK e credenciais Steam, App ID, Depots e hooks. Os resultados aparecem na tela de Revisão, e a execução é bloqueada quando há erros.
- **Hooks de pipeline**: rode seus próprios comandos antes e depois do Git, da build Unreal, do ZIP e do upload Steam, além de ao concluir ou falhar. Os hooks recebem as variáveis `UBS_*` (versão, build, branch, commit, pasta de saída, BuildID Steam e outras).
- **Variáveis de ambiente por perfil**, repassadas ao UAT, ao `steamcmd` e aos hooks.
- **Git mais completo**: atualização de submódulos, `git lfs pull` e **tag automática** (ex.: `v1.2.0-b45`, com push opcional) quando a pipeline termina com sucesso.
- **Resumo de erros e avisos** nos detalhes de cada build, com as linhas do log agrupadas e contadas.

### Correções

- O **Auto-Stash** agora sempre devolve suas alterações locais, inclusive quando o checkout ou o pull falha, e a branch anterior é restaurada mesmo se a build falhar ou for cancelada.
- O `ProjectVersion` gravado no `DefaultGame.ini` é revertido após a build quando o Git Sync roda, evitando working tree sujo na execução seguinte.
- O Depot de servidor usa a pasta `*Server` quando cliente e servidor compartilham a plataforma.
- `steamcmd` que reporta `ERROR!` ou `Login Failure` não é mais tratado como upload concluído.
- Edições feitas no perfil durante uma build não são mais sobrescritas ao incrementar o número da build.
- Configurações, perfis, histórico, cofre, fila e agendamentos são gravados de forma atômica. Arquivos corrompidos são isolados em vez de impedir o app de abrir.
- O limite do histórico não remove mais builds fixadas, e não é mais possível iniciar duas execuções ao mesmo tempo (janela + bandeja).
- A política de retenção também apaga os `.zip` das builds antigas.
- "Somente upload" usa a mesma pasta de origem na Revisão, na execução e na bandeja.
- Corrigidos os acentos quebrados na tela de Boas-vindas e nas Configurações.

### Bastidores

- CI em pull requests (TypeScript, build do frontend, clippy e testes Rust no Windows) e verificação automática de encoding UTF-8.
- O `App.tsx` foi dividido em hooks, contexto e telas, o que facilita a evolução da interface.

---

## [v1.1.0] — Experiência Visual Refinada, Perfil, Sons e Navegação Flexível

### Novidades

- **Tela de Boas-vindas interativa**: escolha seu apelido, o tema visual (`Claro`, `Cinza` ou `Escuro`) e o estilo da barra lateral já na primeira abertura.
- **Barra lateral adaptável (`Ícones e textos` ou `Somente ícones`)**: alterne a qualquer momento pelo botão de recolher no topo da navegação ou nas configurações, com suporte a tooltips rápidos no modo compacto.
- **Perfil do usuário e assinatura de exportação**: personalize como o aplicativo chama você e assine automaticamente arquivos `.buildprofile.json` exportados para compartilhar com a equipe.
- **Tela única de Configurações com busca em tempo real**: role por todas as categorias sem precisar trocar de abas e filtre qualquer opção por nome, categoria ou palavra-chave.
- **Sons e modos personalizados de notificação**: configure alertas ao concluir etapas ou pipelines entre `Mensagem e som`, `Somente mensagem`, `Somente som` ou `Desativadas`, com escolha de timbre, volume e teste imediato.
- **Janela automática de Patch Notes (`.md`)**: a cada nova atualização instalada, confira o resumo formatado diretamente das notas da Release no GitHub.

### Melhorias de Design e UI/UX

- **Gradientes elegantes de perfil**: as cores de cada perfil agora formam gradientes suaves nas abas ativas, botões principais, cartões em destaque e na iluminação ambiente da janela.
- **Coerência geométrica e tipográfica**: padronização dos cantos arredondados (`12px` em controles e cartões, `16px` em janelas/modais), altura de controles (`40px`) e escala tipográfica consistente em todas as telas.
- **Mais respiro visual**: espaçamentos revisados entre cartões, tabelas, formulários e diálogos para leitura confortável sem compactação excessiva.
- **Bandeja do Windows redesenhada**: hierarquia clara de fontes, espaçamentos equilibrados, indicadores de progresso refinados e diálogos alinhados ao sistema visual.

---

## [v1.0.5] — Atualizações Automáticas, Bandeja do Windows e Tema Escuro (Onyx)

### Destaques

- **Auto-updater integrado**: verificação e download em segundo plano via GitHub Releases com assinatura Tauri.
- **Operação completa pela Bandeja do Windows**: acompanhe o progresso da pipeline, troque de perfil e dispare builds sem abrir a janela principal.
- **Três temas visuais**: suporte completo aos modos `Claro`, `Cinza` e `Escuro` com transição circular suave.
