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
