# Git e versões

O que a próxima build usa aparece nos chips do card. Clicar no chip é o único jeito de mudar.

## Branch da build

Escolher uma branch no card nunca troca a branch da pasta do projeto.

| Alvo | Onde gera | O que entra |
| --- | --- | --- |
| A branch que está aberta | Na própria pasta do projeto | Tudo, inclusive o que não foi commitado |
| Outra branch ou um commit | Em uma cópia temporária (`git worktree`), apagada quando a build termina | Só o que está commitado |

- A regra fica em `src-tauri/src/build_source/`. A pasta do projeto nunca passa por checkout, stash ou reset.
- O pull é a seta ao lado da branch escolhida e a primeira opção em **Opções de Git**. Vale para o projeto, não
  para uma branch. **Com pull**, a build busca a branch e avança (`fast-forward`). Se ela divergiu ou o remoto não
  respondeu, a build para com o motivo. **Sem pull**, funciona sem internet e usa os commits que já estão no PC.
- Num lote (várias builds em um clique), a primeira build fixa o commit e as outras usam o mesmo.

### Cópia temporária

A cópia existe só durante as builds de um clique, em `<raiz>\<Projeto>-<id curto>`. A raiz padrão vai para o disco
do projeto.

- **Não duplica os assets**: os arquivos do Git LFS entram como links para os que o repositório já guarda em
  `.git/lfs` (`lfs.rs`). O objeto fica somente leitura, então nada que rode na cópia altera o original. São copiados
  de verdade só os arquivos em que a build escreve (`Binaries`, `Build`, `Config`, `Intermediate`, `Saved`, `.ini`,
  `.uproject`, `.uplugin`) e tudo, quando a cópia fica em outro disco. Sem LFS, os arquivos da branch são copiados e
  o espaço volta no fim.
- **Submódulos** são `worktrees` dos clones que já estão no PC. Só é baixado o que não está aqui.
- **No fim do clique** a pasta é renomeada e apagada em segundo plano, com sucesso, falha ou cancelamento. Se algum
  programa ainda segura um arquivo, o app tenta de novo por alguns minutos e ao abrir.
- **Manter a cópia entre builds** (Opções de Git, Avançado) deixa a pasta no disco. A build seguinte compila só o C++
  que mudou. Sem isso, o C++ da outra branch compila do zero. O cook quase não muda, porque o cache da Unreal é do PC.
- **Ao abrir**, o app apaga as cópias de versões antigas e de builds interrompidas (`leftovers.rs`). Continua no disco
  a que pode ter trabalho de alguém (`unsaved_work.rs`): branch aberta, arquivo alterado, commit próprio ou autosave.
- Uma build nunca escreve por cima desse trabalho: a cópia antiga é guardada ao lado, com `-guardada` no nome.
- Uma pasta escolhida à mão só é usada se estiver vazia ou se foi criada pelo app. Com uma branch aberta nela ou
  arquivos alterados por alguém, a build é recusada.

## Versão da build

| Escolha | Resultado |
| --- | --- |
| Próxima | Maior versão conhecida, mais um na última parte do formato |
| A mesma de novo | A última versão, em outra configuração ou por cima da mesma |
| Digitada | Exatamente o que foi digitado, no formato do projeto |

- "Conhecida" soma o histórico deste PC, o registro do perfil e, com o Google Drive ligado, as builds de todo o time
  (`src-tauri/src/version_history/`). Um perfil desatualizado não volta o número.
- A versão é decidida no começo da build, não no clique. Uma build que falha antes de gerar o pacote devolve o
  número. Uma que gerou o pacote e falhou no envio fica com ele.
- As builds de um mesmo clique dividem a versão. A escolha vale para um clique e depois volta para "Próxima".
- Gerar de novo a mesma versão, configuração e plataforma substitui a pasta, o ZIP e o arquivo no Drive. Uma
  configuração diferente ganha nome próprio.

### Registro no Google Drive

A pasta `_UnrealBuildStudio`, dentro do destino do projeto, guarda um arquivo vazio por build com versão,
configuração, plataforma, autor e estado. Ao começar, o app cria o registro "gerando" e lê a pasta outra vez: se
duas pessoas pegaram o mesmo número, quem registrou depois passa para o próximo. Um registro "gerando" vence em
12 horas.

Sem resposta do Drive, a versão sai da última consulta salva e do histórico deste PC, com aviso no log. Se alguém
gerou o mesmo número nesse meio tempo, o evento `version-conflict` avisa quando a conexão volta e o chip da versão
mostra quem foi.
