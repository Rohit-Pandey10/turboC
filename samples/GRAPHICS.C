#include <graphics.h>
#include <conio.h>
#include <stdio.h>

/* graphics.h BGI demo for Turbo C++ 3.0.
   Ensure EGAVGA.BGI is in C:\TC\BGI and in the IDE:
   Options -> Linker -> Libraries -> [X] Graphics library is checked. */
int main(void) {
    int gd = DETECT, gm;
    int err;

    initgraph(&gd, &gm, "C:\\TC\\BGI");
    err = graphresult();
    if (err != grOk) {
        printf("Graphics init error (%d): %s\n", err, grapherrormsg(err));
        printf("Verify EGAVGA.BGI exists in C:\\TC\\BGI\n");
        printf("and Graphics library is enabled in Options -> Linker -> Libraries.\n");
        getch();
        return 1;
    }

    setcolor(LIGHTCYAN);
    line(60, 60, 580, 420);
    line(580, 60, 60, 420);

    setcolor(YELLOW);
    circle(320, 240, 120);

    setcolor(LIGHTGREEN);
    rectangle(140, 90, 500, 390);

    setcolor(WHITE);
    outtextxy(195, 30, "Turbo C++ 3.0 BGI Graphics Demo");
    outtextxy(195, 440, "Press any key to return to IDE...");

    getch();
    closegraph();
    return 0;
}
