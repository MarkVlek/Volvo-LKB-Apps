import { animate, state, style, transition, trigger } from "@angular/animations";

// Both states are filter: none — the tiles no longer blur or grey out. Kept rather than removed
// because the inline filter it sets is what holds back the stylesheet's brightness(50%) on
// .img-container; dropping the trigger would darken every tile.
const time: string = "0";

export const darkenOverTime =
    trigger('darkenOverTime', [
        state('false', style({ filter: "none" })),
        state('true', style({ filter: "none" })),
        transition('false => true', animate(time + 's', style({ filter: "none" }))),
        transition('true => false', animate(time + 's', style({ filter: "none" })))
    ])


