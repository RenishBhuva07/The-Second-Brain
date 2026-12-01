import { memo, useId } from 'react';

interface NeuralConsciousnessArtworkProps {
  className?: string;
}

const LEFT_OUTER_PATH = 'M 576 172 C 576 116, 514 94, 462 114 C 426 128, 408 158, 396 184 C 366 174, 326 184, 298 214 C 272 242, 268 280, 282 310 C 234 328, 198 372, 196 426 C 194 470, 218 504, 238 528 C 210 558, 202 608, 222 652 C 240 694, 284 718, 326 718 C 340 764, 386 798, 448 800 C 516 802, 576 768, 576 706 Z';
const RIGHT_OUTER_PATH = 'M 624 172 C 624 116, 686 94, 738 114 C 774 128, 792 158, 804 184 C 834 174, 874 184, 902 214 C 928 242, 932 280, 918 310 C 966 328, 1002 372, 1004 426 C 1006 470, 982 504, 962 528 C 990 558, 998 608, 978 652 C 960 694, 916 718, 874 718 C 860 764, 814 798, 752 800 C 684 802, 624 768, 624 706 Z';
const LEFT_INNER_PATH = 'M 560 184 C 560 138, 508 114, 466 132 C 436 146, 420 172, 408 198 C 378 190, 340 198, 314 226 C 290 252, 286 286, 298 314 C 254 332, 218 374, 216 426 C 214 468, 236 498, 256 524 C 228 552, 220 600, 238 642 C 254 682, 294 702, 336 702 C 352 746, 392 778, 448 780 C 508 782, 560 752, 560 698 Z';
const RIGHT_INNER_PATH = 'M 640 184 C 640 138, 692 114, 734 132 C 764 146, 780 172, 792 198 C 822 190, 860 198, 886 226 C 910 252, 914 286, 902 314 C 946 332, 982 374, 984 426 C 986 468, 964 498, 944 524 C 972 552, 980 600, 962 642 C 946 682, 906 702, 864 702 C 848 746, 808 778, 752 780 C 692 782, 640 752, 640 698 Z';

const ORGANIC_PRIMARY_FOLDS: ReadonlyArray<{ d: string; w: number }> = [{"d":"M 558 188 C 534 152, 488 134, 464 162 C 446 184, 468 214, 494 218 C 524 222, 540 246, 522 272 C 504 298, 464 294, 444 268","w":2.2},{"d":"M 424 188 C 434 218, 420 246, 392 248 C 362 250, 344 226, 322 232","w":2},{"d":"M 382 204 C 378 224, 358 232, 340 220","w":1.6},{"d":"M 300 264 C 328 260, 352 280, 342 308 C 332 336, 358 362, 392 346 C 424 330, 448 352, 438 386 C 428 416, 386 424, 360 402","w":2.2},{"d":"M 558 296 C 534 296, 512 314, 516 340 C 520 366, 546 376, 558 368","w":1.9},{"d":"M 498 298 C 472 308, 462 338, 478 362 C 492 384, 476 414, 448 416","w":1.9},{"d":"M 232 368 C 266 356, 302 374, 300 408 C 298 442, 260 458, 224 446","w":2.2},{"d":"M 222 478 C 254 470, 286 488, 300 460 C 314 432, 346 424, 368 446","w":1.8},{"d":"M 250 512 C 284 494, 320 508, 336 476 C 350 448, 386 444, 408 468 C 430 492, 468 486, 488 456 C 504 432, 534 426, 558 438","w":2.4},{"d":"M 558 518 C 530 510, 506 530, 512 558 C 518 584, 544 590, 558 582","w":1.9},{"d":"M 244 568 C 276 546, 318 558, 326 592 C 334 624, 374 632, 400 604 C 424 578, 462 586, 474 618","w":2.2},{"d":"M 234 628 C 262 616, 290 632, 286 662 C 282 688, 312 702, 342 688","w":2},{"d":"M 436 520 C 408 532, 404 564, 428 580 C 454 598, 494 584, 516 610","w":1.9},{"d":"M 558 638 C 530 634, 514 656, 524 680 C 532 698, 548 702, 558 694","w":1.8},{"d":"M 350 714 C 378 682, 418 684, 434 718 C 448 748, 488 748, 514 716 C 530 696, 548 696, 558 708","w":2.2},{"d":"M 374 752 C 402 742, 430 756, 456 768 C 492 782, 532 762, 552 732","w":1.9}];
const ORGANIC_COMPANION_CONTOURS: readonly string[] = ["M 548 192 C 526 160, 488 144, 470 168 C 456 186, 474 206, 496 210","M 526 238 C 534 252, 526 270, 510 282","M 416 196 C 424 220, 412 240, 388 240","M 308 272 C 330 270, 346 286, 336 312 C 328 334, 348 352, 378 342","M 402 354 C 424 342, 440 360, 430 388","M 238 376 C 268 366, 294 382, 292 410 C 290 434, 260 448, 232 440","M 258 518 C 288 502, 322 514, 338 486 C 352 458, 382 454, 402 474","M 426 488 C 450 498, 478 488, 494 464 C 508 442, 532 436, 552 446","M 252 574 C 280 554, 314 566, 320 594 C 326 620, 360 632, 388 614","M 242 634 C 266 624, 286 638, 282 664","M 358 718 C 382 690, 416 692, 428 722 C 440 748, 474 752, 502 728","M 384 740 C 408 732, 432 742, 456 754 C 488 768, 524 752, 544 726","M 396 762 C 422 758, 446 768, 468 776 C 498 784, 530 770, 548 746","M 462 724 C 482 726, 502 714, 514 696","M 442 530 C 420 540, 418 564, 438 576"];
const ORGANIC_HATCH_CLUSTERS: readonly string[] = ["M 476 164 L 484 172","M 484 158 L 492 167","M 492 154 L 500 163","M 500 152 L 508 161","M 332 292 L 340 298","M 330 302 L 338 308","M 332 312 L 340 316","M 264 380 L 272 388","M 272 384 L 280 392","M 278 390 L 286 398","M 282 398 L 290 406","M 346 474 L 354 482","M 354 468 L 362 476","M 364 464 L 372 472","M 374 462 L 380 470","M 278 564 L 286 572","M 288 562 L 296 570","M 298 564 L 304 574","M 306 570 L 312 580","M 382 698 L 388 708","M 392 694 L 398 704","M 402 694 L 408 704","M 412 698 L 416 708","M 458 468 L 466 476","M 468 464 L 476 472","M 476 458 L 484 466"];
const ORGANIC_MAIN_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [{"x":472,"y":190,"r":12},{"x":334,"y":274,"r":12},{"x":268,"y":468,"r":12},{"x":406,"y":468,"r":12},{"x":326,"y":650,"r":12},{"x":492,"y":374,"r":13},{"x":492,"y":484,"r":13},{"x":492,"y":594,"r":13}];
const ORGANIC_NEURON_SOMAS: ReadonlyArray<{ x: number; y: number; r: number }> = [{"x":416,"y":312,"r":5.2},{"x":356,"y":392,"r":4.8},{"x":358,"y":556,"r":5.2},{"x":438,"y":688,"r":5.8},{"x":522,"y":264,"r":4.2},{"x":294,"y":368,"r":4.2},{"x":288,"y":582,"r":4.2},{"x":516,"y":702,"r":4.8},{"x":448,"y":224,"r":3.6},{"x":382,"y":522,"r":3.6},{"x":470,"y":646,"r":3.8},{"x":316,"y":528,"r":3.4},{"x":364,"y":262,"r":3.4}];
const ORGANIC_NEURAL_PATHS: readonly string[] = ["M 472 190 C 446 254, 412 314, 334 274","M 472 190 C 456 278, 430 380, 406 468","M 472 190 C 502 252, 514 314, 492 374","M 334 274 C 300 340, 278 404, 268 468","M 334 274 C 380 332, 406 400, 406 468","M 334 274 C 396 314, 444 346, 492 374","M 268 468 C 318 478, 362 478, 406 468","M 268 468 C 284 534, 304 594, 326 650","M 406 468 C 438 480, 466 484, 492 484","M 406 468 C 386 534, 358 594, 326 650","M 406 468 C 436 520, 464 558, 492 594","M 326 650 C 388 634, 442 616, 492 594","M 326 650 C 368 686, 408 696, 438 688","M 438 688 C 464 662, 480 630, 492 594"];
const ORGANIC_DENDRITIC_BRANCHES: readonly string[] = ["M 416 312 C 390 342, 372 366, 356 392","M 416 312 C 426 290, 442 276, 460 270","M 416 312 C 438 318, 458 332, 472 350","M 356 392 C 324 388, 306 378, 294 368","M 356 392 C 350 450, 354 504, 358 556","M 356 392 C 334 408, 314 422, 298 442","M 358 556 C 326 572, 304 580, 288 582","M 358 556 C 392 586, 432 618, 470 646","M 358 556 C 344 586, 336 614, 326 650","M 470 646 C 492 670, 506 688, 516 702","M 472 190 C 496 216, 512 242, 522 264","M 448 224 C 424 218, 398 222, 378 238","M 382 522 C 344 514, 308 524, 282 544","M 438 688 C 466 714, 492 716, 516 702","M 294 368 C 272 356, 254 358, 240 370","M 288 582 C 266 592, 250 606, 242 624","M 522 264 C 538 258, 548 244, 552 228","M 364 262 C 348 256, 332 254, 316 260","M 316 528 C 294 522, 272 524, 254 536"];

const DIGITAL_MAIN_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [{"x":728,"y":190,"r":12},{"x":866,"y":274,"r":12},{"x":932,"y":468,"r":12},{"x":794,"y":468,"r":12},{"x":874,"y":650,"r":12},{"x":708,"y":374,"r":13},{"x":708,"y":484,"r":13},{"x":708,"y":594,"r":13}];
const DIGITAL_VIA_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [{"x":678,"y":256,"r":4.6},{"x":676,"y":704,"r":5},{"x":742,"y":544,"r":4.4},{"x":924,"y":586,"r":4.2},{"x":734,"y":152,"r":4},{"x":828,"y":222,"r":4},{"x":814,"y":744,"r":4.4},{"x":896,"y":406,"r":4.5},{"x":766,"y":678,"r":5.2},{"x":646,"y":178,"r":3.4},{"x":956,"y":440,"r":3.6},{"x":944,"y":640,"r":3.6}];
const DIGITAL_VIA_MATRIX: ReadonlyArray<{ x: number; y: number }> = [{"x":890,"y":318},{"x":816,"y":178},{"x":904,"y":318},{"x":829,"y":178},{"x":918,"y":318},{"x":842,"y":178},{"x":890,"y":332},{"x":816,"y":191},{"x":904,"y":332},{"x":829,"y":191},{"x":918,"y":332},{"x":842,"y":191},{"x":890,"y":346},{"x":816,"y":204},{"x":904,"y":346},{"x":829,"y":204},{"x":918,"y":346},{"x":842,"y":204}];
const DIGITAL_PRIMARY_TRACES: readonly string[] = ["M 728 190 L 764 226 L 832 226 L 866 274","M 728 190 L 728 294 L 794 360 L 794 468","M 728 190 L 708 210 L 708 374","M 866 274 L 912 320 L 912 424 L 932 468","M 866 274 L 848 292 L 848 368 L 794 422 L 794 468","M 866 274 L 808 274 L 708 374","M 932 468 L 794 468","M 932 468 L 932 544 L 874 602 L 874 650","M 794 468 L 748 468 L 732 484 L 708 484","M 794 468 L 794 556 L 874 636 L 874 650","M 794 468 L 764 498 L 764 538 L 708 594","M 874 650 L 814 650 L 758 594 L 708 594","M 874 650 L 836 678 L 766 678","M 766 678 L 766 644 L 708 594"];
const DIGITAL_CIRCUIT_BUSES: readonly string[] = ["M 648 176 L 688 176 L 704 192 L 704 332","M 648 184 L 682 184 L 696 198 L 696 332","M 648 192 L 676 192 L 688 204 L 688 332","M 648 200 L 670 200 L 680 210 L 680 332","M 754 156 L 782 184 L 782 273","M 764 162 L 790 188 L 790 273","M 782 315 L 782 344 L 754 372 L 754 401","M 790 315 L 790 348 L 812 370 L 836 370 L 866 400 L 908 400","M 721 414 L 704 414 L 684 394","M 721 426 L 698 426 L 672 452","M 763 414 L 786 414 L 808 392","M 742 443 L 742 468 L 722 484","M 812 378 L 832 378 L 862 408 L 908 408","M 812 386 L 828 386 L 858 416 L 908 416","M 660 256 L 660 432 L 682 454","M 668 256 L 668 426 L 690 448","M 660 514 L 660 686 L 676 704","M 668 514 L 668 680 L 684 698","M 794 494 L 834 494 L 858 518 L 858 529","M 804 504 L 830 504 L 850 524 L 850 529","M 888 548 L 924 548 L 948 572 L 948 622","M 888 558 L 918 558 L 940 580 L 940 622","M 862 575 L 862 608 L 844 626 L 802 626","M 742 544 L 742 618 L 716 644 L 709 651","M 734 552 L 734 614 L 708 640 L 696 637","M 684 675 L 684 714 L 714 744 L 758 744 L 784 770","M 694 675 L 694 708 L 718 732 L 762 732 L 790 760","M 766 694 L 766 726 L 792 752 L 842 752","M 776 694 L 776 720 L 798 742 L 842 742","M 888 666 L 912 666 L 934 644","M 852 688 L 852 714 L 824 742","M 956 440 L 972 440 L 972 496 L 952 516","M 958 552 L 966 560 L 966 616 L 942 640","M 678 144 L 714 144 L 734 164"];
const MICROCHIPS: ReadonlyArray<{ cx: number; cy: number; w: number; h: number; pins: number }> = [{"cx":786,"cy":294,"w":34,"h":28,"pins":4},{"cx":862,"cy":552,"w":38,"h":32,"pins":5},{"cx":742,"cy":422,"w":28,"h":28,"pins":4},{"cx":690,"cy":656,"w":24,"h":24,"pins":3}];

const CENTRAL_BRIDGES: ReadonlyArray<{ left: string; right: string }> = [{"left":"M 492 374 C 538 394, 568 416, 600 430","right":"M 600 430 L 642 406 L 708 374"},{"left":"M 492 484 C 536 462, 568 446, 600 430","right":"M 600 430 L 648 454 L 708 484"},{"left":"M 492 484 C 538 504, 568 524, 600 540","right":"M 600 540 L 648 514 L 708 484"},{"left":"M 492 594 C 536 572, 568 556, 600 540","right":"M 600 540 L 648 564 L 708 594"},{"left":"M 492 374 C 536 374, 568 374, 600 374","right":"M 600 374 L 708 374"},{"left":"M 492 594 C 536 594, 568 594, 600 594","right":"M 600 594 L 708 594"}];
const SECONDARY_COMMISSURES: ReadonlyArray<{ left: string; right: string; mid: { x: number; y: number } }> = [{"left":"M 556 228 C 574 236, 586 242, 600 244","right":"M 600 244 L 624 244 L 644 228","mid":{"x":600,"y":244}},{"left":"M 556 274 C 574 282, 586 286, 600 288","right":"M 600 288 L 624 288 L 644 274","mid":{"x":600,"y":288}},{"left":"M 556 324 C 574 330, 586 334, 600 335","right":"M 600 335 L 624 335 L 644 324","mid":{"x":600,"y":335}},{"left":"M 556 646 C 574 648, 586 650, 600 650","right":"M 600 650 L 624 650 L 644 646","mid":{"x":600,"y":650}},{"left":"M 556 694 C 574 692, 586 690, 600 690","right":"M 600 690 L 624 690 L 644 694","mid":{"x":600,"y":690}}];

const ORBITAL_ARCS: readonly string[] = ["M 218 242 A 455 455 0 0 1 398 110","M 802 110 A 455 455 0 0 1 982 242","M 138 380 A 492 492 0 0 0 166 646","M 1062 380 A 492 492 0 0 1 1034 646","M 284 74 A 525 525 0 0 1 486 34","M 714 34 A 525 525 0 0 1 916 74"];
const OUTER_ORGANIC_FILAMENTS: ReadonlyArray<{ d: string; nodes: ReadonlyArray<{ x: number; y: number; r: number }>; op: number }> = [{"d":"M 432 132 C 412 96, 384 74, 344 62","nodes":[{"x":388,"y":82,"r":3.2},{"x":344,"y":62,"r":2.3}],"op":0.72},{"d":"M 388 82 C 378 58, 362 42, 340 34","nodes":[{"x":340,"y":34,"r":1.8}],"op":0.44},{"d":"M 290 228 C 250 198, 212 192, 172 204","nodes":[{"x":222,"y":196,"r":3},{"x":172,"y":204,"r":2.2}],"op":0.65},{"d":"M 222 196 C 202 170, 186 150, 168 142","nodes":[{"x":168,"y":142,"r":1.8}],"op":0.38},{"d":"M 200 410 C 162 394, 126 398, 92 420","nodes":[{"x":138,"y":400,"r":3},{"x":92,"y":420,"r":2.2}],"op":0.6},{"d":"M 138 400 C 118 376, 98 362, 78 360","nodes":[{"x":78,"y":360,"r":1.8}],"op":0.35},{"d":"M 214 574 C 172 588, 136 614, 110 644","nodes":[{"x":154,"y":604,"r":3},{"x":110,"y":644,"r":2}],"op":0.55}];
const OUTER_DIGITAL_FILAMENTS: ReadonlyArray<{ d: string; nodes: ReadonlyArray<{ x: number; y: number; r: number }>; op: number }> = [{"d":"M 768 132 L 796 104 L 796 76 L 856 62","nodes":[{"x":796,"y":76,"r":3.2},{"x":856,"y":62,"r":2.3}],"op":0.72},{"d":"M 796 76 L 826 46 L 860 34","nodes":[{"x":860,"y":34,"r":1.8}],"op":0.44},{"d":"M 910 228 L 948 196 L 996 196 L 1028 204","nodes":[{"x":978,"y":196,"r":3},{"x":1028,"y":204,"r":2.2}],"op":0.65},{"d":"M 978 196 L 1004 168 L 1032 142","nodes":[{"x":1032,"y":142,"r":1.8}],"op":0.38},{"d":"M 1000 410 L 1038 398 L 1078 398 L 1108 420","nodes":[{"x":1062,"y":398,"r":3},{"x":1108,"y":420,"r":2.2}],"op":0.6},{"d":"M 1062 398 L 1088 372 L 1122 360","nodes":[{"x":1122,"y":360,"r":1.8}],"op":0.35},{"d":"M 986 574 L 1028 594 L 1058 624 L 1090 644","nodes":[{"x":1046,"y":612,"r":3},{"x":1090,"y":644,"r":2}],"op":0.55}];

const CRADLE_LEFT_OUTER_ARC = 'M 182 768 A 462 388 0 0 0 600 966';
const CRADLE_RIGHT_OUTER_ARC = 'M 600 966 A 462 388 0 0 0 1018 768';
const CRADLE_LEFT_INNER_LINE = 'M 250 774 L 324 842 L 414 892 L 508 910 L 600 910';
const CRADLE_RIGHT_INNER_LINE = 'M 600 910 L 692 910 L 786 892 L 876 842 L 950 774';
const CRADLE_LEFT_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [{"x":182,"y":768,"r":11},{"x":250,"y":774,"r":9},{"x":324,"y":842,"r":9.5},{"x":414,"y":892,"r":10},{"x":508,"y":910,"r":10.5}];
const CRADLE_RIGHT_NODES: ReadonlyArray<{ x: number; y: number; r: number }> = [{"x":692,"y":910,"r":10.5},{"x":786,"y":892,"r":10},{"x":876,"y":842,"r":9.5},{"x":950,"y":774,"r":9},{"x":1018,"y":768,"r":11}];
const CRADLE_TICKS: ReadonlyArray<{ x1: number; y1: number; x2: number; y2: number; isRight: boolean }> = [{"x1":885.5,"y1":890.2,"x2":891.6,"y2":898.1,"isRight":true},{"x1":854.1,"y1":908.9,"x2":857.1,"y2":913.5,"isRight":true},{"x1":821.1,"y1":925.3,"x2":825.8,"y2":934.1,"isRight":true},{"x1":786.5,"y1":939.3,"x2":788.7,"y2":944.4,"isRight":true},{"x1":750.8,"y1":951,"x2":754,"y2":960.5,"isRight":true},{"x1":714,"y1":960.1,"x2":715.3,"y2":965.5,"isRight":true},{"x1":676.4,"y1":966.7,"x2":678,"y2":976.6,"isRight":true},{"x1":638.3,"y1":970.7,"x2":638.8,"y2":976.2,"isRight":true},{"x1":561.7,"y1":970.7,"x2":561.2,"y2":976.2,"isRight":false},{"x1":523.6,"y1":966.7,"x2":522,"y2":976.6,"isRight":false},{"x1":486,"y1":960.1,"x2":484.7,"y2":965.5,"isRight":false},{"x1":449.2,"y1":951,"x2":446,"y2":960.5,"isRight":false},{"x1":413.5,"y1":939.3,"x2":411.3,"y2":944.4,"isRight":false},{"x1":378.9,"y1":925.3,"x2":374.2,"y2":934.1,"isRight":false},{"x1":345.9,"y1":908.9,"x2":342.9,"y2":913.5,"isRight":false},{"x1":314.5,"y1":890.2,"x2":308.4,"y2":898.1,"isRight":false}];

const MEDIAL_BRIDGE_Y = [374, 484, 594] as const;

const ORG_STROKE = 'var(--nc-organic, rgb(var(--color-ink)))';
const ORG_SUB_STROKE = 'var(--nc-organic-2, rgb(var(--color-muted)))';
const DIG_STROKE = 'var(--nc-digital, rgb(var(--color-accent)))';
const DIG_SUB_STROKE = 'var(--nc-digital-2, rgb(var(--color-accent-2)))';
const CANVAS_FILL = 'var(--nc-canvas, rgb(var(--color-canvas)))';

/**
 * Bespoke dual-hemisphere Neural Consciousness SVG illustration derived from
 * src/assets/neural-consciousness.svg and The Second Brain official logo.
 */
export const NeuralConsciousnessArtwork = memo(function NeuralConsciousnessArtwork({
  className = '',
}: NeuralConsciousnessArtworkProps) {
  const uid = useId().replace(/:/g, '');
  const leftClipId = `nc-left-clip-${uid}`;
  const rightClipId = `nc-right-clip-${uid}`;
  const fissureGradId = `nc-fissure-grad-${uid}`;
  const pcbGridId = `nc-pcb-grid-${uid}`;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="65 96 948 878"
      preserveAspectRatio="xMaxYMid meet"
      fill="none"
      focusable="false"
      aria-hidden="true"
      className={className}
    >
      <defs>
        <clipPath id={leftClipId}>
          <path d={LEFT_INNER_PATH} />
        </clipPath>
        <clipPath id={rightClipId}>
          <path d={RIGHT_INNER_PATH} />
        </clipPath>

        <linearGradient
          id={fissureGradId}
          x1="600"
          y1="170"
          x2="600"
          y2="795"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0%" stopColor={DIG_STROKE} stopOpacity="0" />
          <stop offset="22%" stopColor={DIG_STROKE} stopOpacity="0.48" />
          <stop offset="50%" stopColor={DIG_STROKE} stopOpacity="0.82" />
          <stop offset="78%" stopColor={DIG_SUB_STROKE} stopOpacity="0.48" />
          <stop offset="100%" stopColor={DIG_SUB_STROKE} stopOpacity="0" />
        </linearGradient>

        <pattern id={pcbGridId} width="18" height="18" patternUnits="userSpaceOnUse">
          <circle cx="9" cy="9" r="0.85" fill={DIG_SUB_STROKE} fillOpacity="0.38" />
          <path
            d="M 18 0 L 0 0 0 18"
            stroke={DIG_SUB_STROKE}
            strokeWidth="0.35"
            strokeOpacity="0.2"
            fill="none"
          />
        </pattern>
      </defs>

      {/* LAYER 1: Surrounding Neural Atmosphere */}
      <g className="nc-outer-atmosphere">
        <g strokeLinecap="round" opacity="0.52">
          {ORBITAL_ARCS.map((d, idx) => (
            <path
              key={idx}
              d={d}
              stroke={idx % 2 === 0 ? ORG_SUB_STROKE : DIG_SUB_STROKE}
              strokeWidth="0.95"
              strokeDasharray={idx < 2 ? '9 10 2 10' : '4 12'}
            />
          ))}
        </g>

        <g strokeLinecap="round">
          {OUTER_ORGANIC_FILAMENTS.map((f, idx) => (
            <g key={idx} opacity={f.op}>
              <path d={f.d} stroke={ORG_SUB_STROKE} strokeWidth="1.15" />
              {f.nodes.map((n, nIdx) => (
                <circle
                  key={nIdx}
                  cx={n.x}
                  cy={n.y}
                  r={n.r}
                  fill={CANVAS_FILL}
                  stroke={ORG_STROKE}
                  strokeWidth="1.1"
                />
              ))}
            </g>
          ))}
        </g>

        <g strokeLinecap="round" strokeLinejoin="round">
          {OUTER_DIGITAL_FILAMENTS.map((f, idx) => (
            <g key={idx} opacity={f.op}>
              <path d={f.d} stroke={DIG_STROKE} strokeWidth="1.15" />
              {f.nodes.map((n, nIdx) => (
                <circle
                  key={nIdx}
                  cx={n.x}
                  cy={n.y}
                  r={n.r}
                  fill={CANVAS_FILL}
                  stroke={DIG_STROKE}
                  strokeWidth="1.1"
                />
              ))}
            </g>
          ))}
        </g>
      </g>

      {/* LAYER 2: Hemisphere Base Substrates & Double Cortex Silhouettes */}
      <g>
        <path d={LEFT_OUTER_PATH} fill={ORG_STROKE} fillOpacity="0.032" />
        <path d={RIGHT_OUTER_PATH} fill={DIG_STROKE} fillOpacity="0.052" />
        <path d={RIGHT_INNER_PATH} fill={`url(#${pcbGridId})`} clipPath={`url(#${rightClipId})`} />

        <path d={LEFT_OUTER_PATH} stroke={ORG_STROKE} strokeWidth="3.2" strokeLinejoin="round" />
        <path d={LEFT_INNER_PATH} stroke={ORG_STROKE} strokeWidth="1.6" strokeLinejoin="round" opacity="0.72" />

        <path d={RIGHT_OUTER_PATH} stroke={DIG_STROKE} strokeWidth="3.2" strokeLinejoin="round" />
        <path d={RIGHT_INNER_PATH} stroke={DIG_STROKE} strokeWidth="1.6" strokeLinejoin="round" opacity="0.76" />
      </g>

      {/* LAYER 3: Organic Hemisphere (Left) */}
      <g clipPath={`url(#${leftClipId})`} strokeLinecap="round" strokeLinejoin="round">
        <g stroke={ORG_SUB_STROKE} strokeWidth="0.7" opacity="0.58">
          {ORGANIC_HATCH_CLUSTERS.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <g stroke={ORG_SUB_STROKE} strokeWidth="0.9" opacity="0.72">
          {ORGANIC_COMPANION_CONTOURS.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <g stroke={ORG_STROKE}>
          {ORGANIC_PRIMARY_FOLDS.map((s, idx) => (
            <path key={idx} d={s.d} strokeWidth={s.w} opacity="0.9" />
          ))}
        </g>

        <g stroke={ORG_SUB_STROKE} strokeWidth="1.1" opacity="0.78">
          {ORGANIC_DENDRITIC_BRANCHES.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <g stroke={ORG_STROKE} strokeWidth="1.75" opacity="0.88">
          {ORGANIC_NEURAL_PATHS.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <g>
          {ORGANIC_NEURON_SOMAS.map((n, idx) => (
            <circle
              key={idx}
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill={CANVAS_FILL}
              stroke={ORG_STROKE}
              strokeWidth="1.5"
            />
          ))}
        </g>

        <g>
          {ORGANIC_MAIN_NODES.map((n, idx) => (
            <g key={idx}>
              <circle
                cx={n.x}
                cy={n.y}
                r={n.r}
                fill={CANVAS_FILL}
                stroke={ORG_STROKE}
                strokeWidth="2.4"
              />
              <circle cx={n.x} cy={n.y} r={Number((n.r * 0.42).toFixed(1))} fill={ORG_STROKE} opacity="0.88" />
            </g>
          ))}
        </g>
      </g>

      {/* LAYER 4: Digital Hemisphere (Right) */}
      <g clipPath={`url(#${rightClipId})`} strokeLinecap="round" strokeLinejoin="round">
        <g opacity="0.45">
          {DIGITAL_VIA_MATRIX.map((p, idx) => (
            <circle key={idx} cx={p.x} cy={p.y} r="1.4" fill={DIG_SUB_STROKE} />
          ))}
        </g>

        <g stroke={DIG_SUB_STROKE} strokeWidth="1.05" opacity="0.78">
          {DIGITAL_CIRCUIT_BUSES.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <g stroke={DIG_STROKE} strokeWidth="1.85" opacity="0.94">
          {DIGITAL_PRIMARY_TRACES.map((d, idx) => (
            <path key={idx} d={d} />
          ))}
        </g>

        <g>
          {MICROCHIPS.map((chip, idx) => {
            const x = chip.cx - chip.w / 2;
            const y = chip.cy - chip.h / 2;
            const pinLen = 7;
            return (
              <g key={idx}>
                <rect
                  x={x}
                  y={y}
                  width={chip.w}
                  height={chip.h}
                  rx="3"
                  fill={CANVAS_FILL}
                  stroke={DIG_STROKE}
                  strokeWidth="1.7"
                />
                <rect
                  x={x + 5}
                  y={y + 5}
                  width={chip.w - 10}
                  height={chip.h - 10}
                  rx="1.5"
                  fill={DIG_STROKE}
                  fillOpacity="0.09"
                  stroke={DIG_SUB_STROKE}
                  strokeWidth="1.0"
                />
                <circle cx={x + 8} cy={y + 8} r="1.3" fill={DIG_STROKE} />
                <circle cx={chip.cx} cy={chip.cy} r="2.6" fill={DIG_STROKE} />
                {Array.from({ length: chip.pins }).map((_, pinIdx) => {
                  const px = Number((x + ((pinIdx + 1) * chip.w) / (chip.pins + 1)).toFixed(1));
                  const py = Number((y + ((pinIdx + 1) * chip.h) / (chip.pins + 1)).toFixed(1));
                  return (
                    <g key={pinIdx} stroke={DIG_STROKE} strokeWidth="1.15">
                      <line x1={px} y1={y - pinLen} x2={px} y2={y} />
                      <line x1={px} y1={y + chip.h} x2={px} y2={y + chip.h + pinLen} />
                      <line x1={x - pinLen} y1={py} x2={x} y2={py} />
                      <line x1={x + chip.w} y1={py} x2={x + chip.w + pinLen} y2={py} />
                    </g>
                  );
                })}
              </g>
            );
          })}
        </g>

        <g>
          {DIGITAL_VIA_NODES.map((n, idx) => (
            <circle
              key={idx}
              cx={n.x}
              cy={n.y}
              r={n.r}
              fill={CANVAS_FILL}
              stroke={DIG_STROKE}
              strokeWidth="1.5"
            />
          ))}
        </g>

        <g>
          {DIGITAL_MAIN_NODES.map((n, idx) => (
            <g key={idx}>
              <circle
                cx={n.x}
                cy={n.y}
                r={n.r}
                fill={CANVAS_FILL}
                stroke={DIG_STROKE}
                strokeWidth="2.4"
              />
              <circle
                cx={n.x}
                cy={n.y}
                r={Number((n.r * 0.52).toFixed(1))}
                fill="none"
                stroke={DIG_SUB_STROKE}
                strokeWidth="1.15"
              />
              <circle cx={n.x} cy={n.y} r={Number((n.r * 0.25).toFixed(1))} fill={DIG_STROKE} />
            </g>
          ))}
        </g>
      </g>

      {/* LAYER 5: Central Corpus Callosum Bridge */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d="M 600 176 L 607 480 L 600 788 L 593 480 Z" fill={`url(#${fissureGradId})`} opacity="0.78" />
        <line x1="600" y1="186" x2="600" y2="778" stroke={`url(#${fissureGradId})`} strokeWidth="1.7" />

        <g opacity="0.68">
          {SECONDARY_COMMISSURES.map((c, idx) => (
            <g key={idx}>
              <path d={c.left} stroke={ORG_SUB_STROKE} strokeWidth="1.15" />
              <path d={c.right} stroke={DIG_SUB_STROKE} strokeWidth="1.15" />
              <circle cx={c.mid.x} cy={c.mid.y} r="2.7" fill={CANVAS_FILL} stroke={DIG_STROKE} strokeWidth="1.15" />
            </g>
          ))}
        </g>

        <g>
          {CENTRAL_BRIDGES.map((b, idx) => (
            <g key={idx}>
              <path d={b.left} stroke={ORG_STROKE} strokeWidth="2.7" />
              <path d={b.right} stroke={DIG_STROKE} strokeWidth="2.7" />
            </g>
          ))}
          <circle cx="600" cy="374" r="4.6" fill={CANVAS_FILL} stroke={DIG_STROKE} strokeWidth="1.8" />
          <circle cx="600" cy="430" r="6.4" fill={CANVAS_FILL} stroke={DIG_STROKE} strokeWidth="2.1" />
          <circle cx="600" cy="430" r="2.4" fill={DIG_STROKE} />
          <circle cx="600" cy="540" r="6.4" fill={CANVAS_FILL} stroke={DIG_STROKE} strokeWidth="2.1" />
          <circle cx="600" cy="540" r="2.4" fill={DIG_STROKE} />
          <circle cx="600" cy="594" r="4.6" fill={CANVAS_FILL} stroke={DIG_STROKE} strokeWidth="1.8" />
        </g>

        {MEDIAL_BRIDGE_Y.map((y) => (
          <g key={y}>
            <circle cx="492" cy={y} r="13" fill={CANVAS_FILL} stroke={ORG_STROKE} strokeWidth="2.5" />
            <circle cx="492" cy={y} r="5.5" fill={ORG_STROKE} />
            <circle cx="708" cy={y} r="13" fill={CANVAS_FILL} stroke={DIG_STROKE} strokeWidth="2.5" />
            <circle cx="708" cy={y} r="3.6" fill={DIG_STROKE} />
          </g>
        ))}
      </g>

      {/* LAYER 6: Signature Bottom Cradle Arc */}
      <g strokeLinecap="round" strokeLinejoin="round">
        <g opacity="0.52">
          {CRADLE_TICKS.map((t, idx) => (
            <line
              key={idx}
              x1={t.x1}
              y1={t.y1}
              x2={t.x2}
              y2={t.y2}
              stroke={t.isRight ? DIG_SUB_STROKE : ORG_SUB_STROKE}
              strokeWidth="1.05"
            />
          ))}
        </g>

        <path d={CRADLE_LEFT_OUTER_ARC} stroke={ORG_STROKE} strokeWidth="3.2" />
        <path d={CRADLE_RIGHT_OUTER_ARC} stroke={DIG_STROKE} strokeWidth="3.2" />
        <path d={CRADLE_LEFT_INNER_LINE} stroke={ORG_STROKE} strokeWidth="2.2" />
        <path d={CRADLE_RIGHT_INNER_LINE} stroke={DIG_STROKE} strokeWidth="2.2" />

        {CRADLE_LEFT_NODES.map((n, idx) => (
          <g key={idx}>
            <circle cx={n.x} cy={n.y} r={n.r} fill={CANVAS_FILL} stroke={ORG_STROKE} strokeWidth="2.2" />
            <circle cx={n.x} cy={n.y} r={Number((n.r * 0.45).toFixed(1))} fill={ORG_STROKE} opacity="0.85" />
          </g>
        ))}

        {CRADLE_RIGHT_NODES.map((n, idx) => (
          <g key={idx}>
            <circle cx={n.x} cy={n.y} r={n.r} fill={CANVAS_FILL} stroke={DIG_STROKE} strokeWidth="2.2" />
            <circle cx={n.x} cy={n.y} r={Number((n.r * 0.45).toFixed(1))} fill={DIG_STROKE} />
          </g>
        ))}

        <circle cx="600" cy="910" r="14" fill={CANVAS_FILL} stroke={ORG_STROKE} strokeWidth="2.4" />
        <path d="M 600 896 A 14 14 0 0 1 600 924" fill="none" stroke={DIG_STROKE} strokeWidth="2.6" />
        <circle cx="600" cy="910" r="6" fill={DIG_STROKE} />
        <path d="M 600 904 A 6 6 0 0 0 600 916 Z" fill={ORG_STROKE} />
      </g>
    </svg>
  );
});
