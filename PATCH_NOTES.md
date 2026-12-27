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
