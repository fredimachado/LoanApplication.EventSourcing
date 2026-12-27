# Backups e alta disponibilidade

::: tip Em resumo
Tudo o que este sistema sabe está no KurrentDB. Se você o perde, somem todos os pedidos, scores e decisões, e não há de
onde refazê-los. Um **backup** é uma cópia para a qual você pode voltar. **Alta disponibilidade** significa que o sistema
continua funcionando quando uma máquina falha. Para pedidos de verdade você precisa dos dois, e um não substitui o outro.
:::

## Uma sala do arquivo {#one-filing-room}

Se a lista na parede pega fogo, alguém a copia de novo das pastas. Se a sala do arquivo pega fogo, não há de onde copiar.
Por isso o banco guarda um segundo conjunto das pastas em outro prédio.

Um banco que abre três agências, cada uma com um conjunto completo de pastas, consegue ficar aberto quando uma delas
alaga. Mas se alguém põe a folha errada numa pasta, as três agências recebem a folha errada em segundos. Só o conjunto do
outro prédio, o da noite passada, ainda está certo.

## O que se perde sem isso {#what-is-lost-without-it}

| Parte | Se ela se perde | Dá para refazer? |
|---|---|---|
| Os eventos no KurrentDB | Todos os pedidos somem | **Não** |
| As posições dos dois workers | Eles começariam no lugar errado | Não precisa, elas também estão no KurrentDB |
| A lista da aplicação web | Fica vazia por um momento | Sim, a partir dos eventos, a cada início |
| Os programas | Eles param | Sim, a partir do repositório |

Este é um lado agradável de guardar os eventos num lugar só. Há uma coisa para fazer backup. Nada mais pode ficar fora de
sintonia com ela.

## O que o exemplo faz hoje {#what-the-sample-does-today}

**Na sua máquina**, os dados ficam dentro do contêiner do KurrentDB e somem com ele, como
[Apague os dados](/pt-BR/operations/reset) descreve. Para dados de exemplo, está certo assim.

**Num servidor**, o [`.kedgr/compose/kurrentdb.yml`](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/.kedgr/compose/kurrentdb.yml) os guarda num volume com nome:

```yaml
    volumes:
      - eventstore-data:/var/lib/kurrentdb
```

Um volume é um armazenamento que o Docker administra separado do contêiner. Os dados sobrevivem a um contêiner novo, a
uma versão nova e a um reinício. Não sobrevivem a um disco quebrado, a um volume apagado nem a um servidor perdido. Há um
KurrentDB, numa máquina, e nenhuma cópia dele em lugar nenhum.

## Faça um backup {#make-a-backup}

O KurrentDB guarda os dados em arquivos comuns. A documentação dele descreve dois jeitos de copiá-los:

- **Um snapshot do disco.** Provedores de nuvem e muitos sistemas de armazenamento conseguem congelar o estado de um
  disco num instante. Isso funciona com o KurrentDB rodando, e é o jeito recomendado.
- **Uma cópia dos arquivos.** Desde a versão 25.1, o KurrentDB precisa estar **parado** para isso, porque ele mantém
  [índices secundários](https://docs.kurrent.io/server/v26.1/features/indexes/secondary.html) que mudam no próprio lugar.
  Eles vêm ligados por padrão. Uma cópia feita com ele rodando pode ficar inconsistente.

Para um servidor pequeno sem snapshots, o segundo jeito poderia ser assim:

::: warning Não faz parte do repositório
Isto é um esboço da ideia. Leia o [guia de backup](https://docs.kurrent.io/server/v26.1/operations/backup.html) do
KurrentDB e pratique numa cópia antes de confiar nele. Restaurar exige um passo a mais, que o guia descreve.
:::

```sh
docker stop <kurrentdb container>
docker run --rm --volumes-from <kurrentdb container> -v "$PWD/backup:/backup" \
  alpine tar czf /backup/kurrentdb.tgz /var/lib/kurrentdb
docker start <kurrentdb container>
```

Nesses minutos, ninguém consegue enviar nem decidir pedidos. E neste exemplo há um segundo passo: depois que o KurrentDB
foi parado, [reinicie os dois workers](/pt-BR/operations/failures), porque eles não assinam de novo sozinhos.

Depois copie o arquivo para outra máquina. Um backup no mesmo disco ajuda contra enganos, não contra um disco quebrado.

### Pratique o caminho de volta {#practice-the-way-back}

Um backup que ninguém nunca restaurou é uma esperança. Restaure um numa máquina de sobra, inicie a aplicação web com ele
e olhe: os pedidos estão lá, e o mais novo é tão novo quanto você espera? Anote quanto tempo levou.

Duas perguntas decidem com que frequência você faz backup e quanto gasta:

- **Quanto podemos perder?** Com um backup por noite, até um dia de pedidos. O nome habitual é recovery point objective.
- **Por quanto tempo podemos ficar fechados?** O tempo de notar, restaurar e conferir. O nome habitual é recovery time
  objective.

## Depois de restaurar {#after-a-restore}

O banco de dados agora é mais velho do que o resto do mundo. Neste sistema, a maior parte disso se resolve sozinha:

- As posições dos workers também estão no backup, então combinam com os eventos dele. Alguns eventos podem ser entregues
  pela segunda vez, e a verificação de versão recusa o trabalho repetido.
- A aplicação web precisa ser reiniciada. Ela ainda tem os pedidos mais novos na memória e pediria eventos depois de uma
  posição que já não existe.
- As abas do navegador precisam ser recarregadas, pelo mesmo motivo.
- **As decisões tomadas depois do backup se perderam.** Pessoas ouviram "aprovado", e o sistema não sabe disso. Nenhum
  software resolve isso. Alguém precisa descobrir o que se perdeu, talvez por e-mails ou logs.

## Fique aberto quando uma máquina falha {#stay-open-when-a-machine-fails}

O KurrentDB pode rodar como um [cluster](https://docs.kurrent.io/server/v26.1/configuration/cluster.html), vários
servidores que têm, cada um, todos os dados. Um deles é o líder e recebe as gravações. Uma gravação só conta como feita
quando mais da metade dos servidores a tem.

| Servidores | Mais da metade | Podem falhar |
|---|---|---|
| 1 | 1 | 0 |
| 3 | 2 | 1 |
| 5 | 3 | 2 |

Dois servidores não seriam melhores do que um, já que os dois são necessários para uma maioria. É por isso que clusters
têm um número ímpar.

Um cluster mantém você aberto quando um servidor falha. Ele não protege de um stream apagado, de um bug que grava eventos
errados nem de uma senha roubada. O cluster copia isso para todos os servidores, fielmente e na hora.

::: details Mais fundo: o que um cluster exigiria deste código
A connection string listaria todos os servidores, e o cliente do KurrentDB encontra o líder. Um cluster normalmente roda
com certificados, enquanto este exemplo usa uma conexão sem criptografia, então a [segurança](/pt-BR/beyond/security) vem
primeiro.

Há mais um ponto. As assinaturas persistentes só rodam no líder. Quando outro servidor vira o líder, as assinaturas dos
workers terminam, e hoje os workers ficariam ociosos depois disso. Um cluster sem workers que assinam de novo
transformaria uma interrupção curta numa parada silenciosa.
:::

Os outros programas são mais fáceis. Os workers não guardam nada, então uma segunda cópia pode assumir a qualquer
momento. A aplicação web também pode rodar em várias cópias; [Mais carga](/pt-BR/beyond/scaling) diz no que prestar
atenção.

## O que este projeto acrescentaria primeiro {#what-this-project-would-add-first}

1. Um backup do volume toda noite no servidor, copiado para outra máquina.
2. Uma restauração praticada, com os passos anotados.
3. Workers que assinam de novo depois de uma interrupção. Sem isso, um cluster traz pouco.
4. Um cluster de três, só quando alguns minutos fora do ar custarem mais do que operá-lo.

## Saiba mais {#learn-more}

- KurrentDB, [Backup and restore](https://docs.kurrent.io/server/v26.1/operations/backup.html)
- KurrentDB, [Highly-available cluster](https://docs.kurrent.io/server/v26.1/configuration/cluster.html)
- Docker, [Volumes](https://docs.docker.com/engine/storage/volumes/)
