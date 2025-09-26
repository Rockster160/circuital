import Cell from "pages/challenges/maze/Cell";

export default class Accessible {
  constructor(map, opts={}) {
    this.map = map
    Cell.removeClass("explored")

    this.startCell = opts.startCell || map.first
    this.finishCell = opts.finishCell || map.finish
    this.walkers = []
    this.completed = false

    this.callback = undefined
  }

  async explore(callback) {
    this.callback = callback
    const walker = new AccessibleWalker(this, [this.startCell])
    while (!this.completed) {
      this.tick()
    }
  }

  cells() {
    const cellsList = new Set()
    this.walkers.forEach((walker) => {
      walker.path.forEach((cell) => {
        cellsList.add(cell)
      })
    })
    return cellsList
  }

  tick() {
    this.walkers.forEach(walker => walker.tick())
    if (!this.walkers.some(walker => walker.active)) {
      this.complete()
    }
  }

  complete() {
    this.completed = true
    this.callback?.(this)
  }
}

class AccessibleWalker {
  constructor(solver, path=[]) {
    this.solver = solver
    this.active = true
    this.distance = path.length
    solver.walkers.push(this)

    const nextCell = path.pop()
    this.path = path
    this.move(nextCell)
  }

  get currentCell() { return this.path[this.path.length-1] }

  tick() {
    if (!this.active) { return }

    const opts = this.currentCell.connections().filter(cell => !cell.hasClass("explored"))
    if (!opts.length) { return this.dead() }

    const [mine, ...splits] = opts
    splits.forEach(splitCell => this.split(splitCell))
    this.move(mine)
  }

  move(cell) {
    if (!cell || cell.door) { this.dead() }

    cell.addClass("explored")
    this.path = [...this.path, cell]
    this.distance = this.path.length
  }

  split(nextCell) {
    new AccessibleWalker(this.solver, [...this.path, nextCell])
  }

  dead() {
    this.active = false
  }
}
