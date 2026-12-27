# Apague os dados

::: tip Em resumo
Tudo o que este exemplo lembra está num lugar só: o contêiner do KurrentDB na sua máquina. Remova esse contêiner, inicie
o exemplo de novo e você tem um banco vazio com quatro pedidos novos. A lista na aplicação web, os scores e as posições
dos workers vêm todos dos eventos, então nada mais precisa ser apagado.
:::

## Esvaziar a sala do arquivo {#emptying-the-filing-room}

No banco de papel, cada fato está numa folha com data dentro de uma pasta. A lista na parede foi copiada das pastas. O
marcador da mesa de crédito, que diz até onde ela chegou, também fica pendurado na sala do arquivo. Esvazie a sala do
arquivo e você tem um banco novo. A lista na parede é apagada toda noite e copiada de novo toda manhã, de qualquer
forma.

O exemplo guarda os dados do mesmo jeito:

| O quê | Onde fica | Sobrevive a um reinício do seu programa? |
|---|---|---|
| Os eventos de cada pedido | KurrentDB | Sim |
| As posições dos workers e os [eventos estacionados](/pt-BR/operations/parked-events) | KurrentDB | Sim |
| A lista da página Applications | Memória da aplicação web | Não, ela é refeita a partir dos eventos |
| O seu nome no formulário de decisão e a escolha entre 2D e 3D | O seu navegador | Sim, e não se refere a nenhum pedido |

Como as posições ficam ao lado dos eventos, elas não podem discordar deles. Um sistema que guarda posições ou listas num
segundo banco precisa apagar os dois juntos.

## Faça {#do-it}

### Com a CLI do Aspire {#with-the-aspire-cli}

Na pasta raiz do repositório:

```sh
aspire stop --force
```

Isso para o AppHost, o programa que inicia todos os outros, e remove os contêineres persistentes dele. O comando não
pede confirmação. Depois inicie o exemplo de novo como [Rode com o Aspire](/pt-BR/run/aspire) mostra.

### Com o Docker {#with-docker}

1. Pare o AppHost, por exemplo com Ctrl+C no terminal dele.
2. Encontre o contêiner. O Aspire dá a ele o nome `eventstore-` mais um código curto:

   ```sh
   docker ps -a --filter name=eventstore
   ```

3. Remova-o, com o nome que apareceu na lista:

   ```sh
   docker rm -f -v eventstore-<code>
   ```

4. Inicie o exemplo de novo.

O `-v` também remove o armazenamento que o Docker criou para esse contêiner. Sem ele, esse armazenamento fica no seu
disco, sem uso.

::: warning Olhe o nome antes de remover
Outros projetos com Aspire também podem ter um recurso chamado `eventstore`. Se a lista tem mais de um contêiner,
compare com o **Container ID**, que o painel do Aspire mostra nos detalhes de `eventstore` enquanto o exemplo roda.
:::

## O que você tem depois {#what-you-have-afterwards}

O KurrentDB começa vazio, os dois workers criam de novo os seus grupos de assinatura, e o Automated Applicants envia os
seus quatro pedidos. Uma página que estava aberta durante a limpeza ainda mostra os pedidos antigos, porque o navegador
só acrescenta e atualiza linhas. Recarregue a página.

Uma coisa a saber sobre um KurrentDB vazio: os workers criam os grupos enquanto o primeiro pedido já está a caminho. Se
um pedido chega antes de o grupo dele existir, ele fica em **Submitted**.
[O que acontece quando uma parte falha](/pt-BR/operations/failures) explica por quê. Clique em **Simulate application**
para ver um pedido novo passar.

::: warning Reinicie também a aplicação web
O KurrentDB pode ganhar um contêiner novo enquanto os outros programas continuam rodando, por exemplo quando você o troca
à mão ou para e inicia o `eventstore` no painel. A aplicação web então ainda tem a lista antiga na memória e pede eventos
depois de uma posição do banco antigo. Os workers perderam as assinaturas. Reinicie os três. Parar e iniciar o AppHost
por completo faz isso por você.
:::

## Você pode perder os dados sem pedir {#you-may-lose-the-data-without-asking}

O contêiner está marcado como **persistente** no AppHost:

```csharp
var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true");
```

[Código](https://github.com/fredimachado/LoanApplication.EventSourcing/blob/main/src/LoanApplication.EventSourcing.AppHost/Program.cs)

Persistente descreve o contêiner, não os dados. Significa que o Aspire deixa o contêiner rodando quando o AppHost para e
o usa de novo na próxima vez. É por isso que os pedidos de ontem ainda estão lá hoje.

Os dados em si ficam num armazenamento que pertence a esse único contêiner. Quando o contêiner some, os eventos somem
junto. Isso acontece quando você o remove, e também quando o Aspire o **substitui**. O Aspire remove o contêiner antigo
e cria outro, vazio, em dois casos:

- **As configurações já não batem com o código.** Uma atualização dos pacotes do Aspire pode trazer uma imagem mais nova
  do KurrentDB, ou você muda uma variável de ambiente nas linhas acima.
- **Ele está parado.** Depois que você reinicia o computador ou o Docker, nada inicia o contêiner de novo, então o
  próximo início do exemplo o encontra parado. O mesmo acontece quando você para e inicia o `eventstore` no painel.

Só um contêiner que está rodando é usado de novo. Para manter os pedidos depois de reiniciar o computador, inicie você
mesmo o contêiner antigo antes de iniciar o exemplo:

```sh
docker start eventstore-<code>
```

[Rode com o Aspire](/pt-BR/run/aspire#what-stays-when-you-stop) diz de onde vem essa regra.

::: details Mais fundo: guardar os dados por mais tempo
**Não está no repositório.** Mais uma chamada dá ao contêiner um [volume](https://docs.docker.com/engine/storage/volumes/)
com nome, uma pasta que o Docker administra e que dura mais do que qualquer contêiner:

```csharp
var eventstore = builder.AddKurrentDB("eventstore", 32113)
    .WithDataVolume()
    .WithLifetime(ContainerLifetime.Persistent)
    .WithEnvironment("EVENTSTORE_ENABLE_ATOM_PUB_OVER_HTTP", "true");
```

Um contêiner substituído encontraria então os mesmos eventos. Apagar os dados exigiria mais um passo, já que remover o
contêiner não removeria mais os dados. `aspire stop --force --volumes` remove os dois.

O exemplo deixa isso de fora. Os dados são inventados, e cada início do AppHost acrescenta mais quatro pedidos, então
começar limpo de vez em quando é bem-vindo.
:::

## Pedidos demais, mas sem vontade de apagar {#too-many-applications-but-no-wish-to-reset}

Cada início do AppHost roda o Automated Applicants, que envia quatro pedidos. Depois de dez inícios você tem quarenta,
mais os que simulou. Nada quebra. A aplicação web lê alguns eventos a mais ao iniciar.

Para começar sem eles, pare o `automated-applicants` no painel assim que ele aparecer, ou remova as linhas dele do
AppHost na sua própria cópia. **Simulate application** continua criando pedidos novos.

## Num servidor {#on-a-server}

Um servidor montado com os arquivos de
[`.kedgr/`](https://github.com/fredimachado/LoanApplication.EventSourcing/tree/main/.kedgr) é diferente. Lá, o KurrentDB
guarda os dados no volume com nome `eventstore-data`, então um deploy novo ou um contêiner novo mantém os eventos.
[Faça o deploy num servidor](/pt-BR/run/kedgr) trata dessa montagem, e
[Backups e alta disponibilidade](/pt-BR/beyond/backup) diz do que o volume não protege você.

## Saiba mais {#learn-more}

- Aspire, [Resource lifetimes](https://aspire.dev/app-host/resource-lifetimes/)
- Aspire, [Persist data with volumes](https://aspire.dev/fundamentals/persist-data-volumes/)
- Aspire, [The aspire stop command](https://aspire.dev/reference/cli/commands/aspire-stop/)
