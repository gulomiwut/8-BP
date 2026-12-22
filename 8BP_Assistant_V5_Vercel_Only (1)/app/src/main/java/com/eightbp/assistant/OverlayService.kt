package com.eightbp.assistant

import android.app.*
import android.content.Intent
import android.content.res.Configuration
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.os.Build
import android.os.IBinder
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.view.*
import android.widget.*
import kotlin.math.*

/** User-calibrated direct-shot guide; never captures other apps or injects touch input. */
class OverlayService : Service() {
    companion object {
        @Volatile var running = false
            private set
        const val STATE_CHANGED = "com.eightbp.assistant.OVERLAY_STATE_CHANGED"
        const val STOP = "com.eightbp.assistant.STOP_OVERLAY"
    }
    private val gateHandler=Handler(Looper.getMainLooper())
    private val revalidate=object:Runnable {
        override fun run(){
            if(!running)return
            Thread{
                val valid=AccountGate.hasSession(BuildConfig.ASSISTANT_BASE_URL)
                gateHandler.post{
                    if(running){if(!valid)stopSelf() else gateHandler.postDelayed(this,60_000)}
                }
            }.start()
        }
    }
    private lateinit var wm: WindowManager
    private var guide: GuideView? = null
    private var toolbar: LinearLayout? = null
    private lateinit var gp: WindowManager.LayoutParams
    private lateinit var tp: WindowManager.LayoutParams
    private lateinit var readout: TextView
    private var placing = -1
    private var radius = 0f
    private val marks = arrayOfNulls<PointF>(4) // cue, object, pocket, current aim
    private val names = arrayOf("bola putih","bola target","lubang","arah bidik saat ini")
    private val ink = intArrayOf(Color.WHITE,0xffffbf54.toInt(),0xff7cffad.toInt(),0xff55c8ff.toInt())
    private fun dp(v: Float) = v * resources.displayMetrics.density
    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == STOP || !Settings.canDrawOverlays(this)) {
            stopSelf(); return START_NOT_STICKY
        }
        if (running) return START_NOT_STICKY
        try {
            val manager = getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel("aim_overlay","Panduan bidikan",NotificationManager.IMPORTANCE_LOW))
            val stopIntent = PendingIntent.getService(this,0,Intent(this,OverlayService::class.java).setAction(STOP),PendingIntent.FLAG_IMMUTABLE)
            val openIntent = PendingIntent.getActivity(this,1,Intent(this,MainActivity::class.java),PendingIntent.FLAG_IMMUTABLE)
            val note = Notification.Builder(this,"aim_overlay")
                .setSmallIcon(android.R.drawable.ic_menu_compass).setContentTitle("8BP • Overlay ON")
                .setContentText("Panduan manual aktif. Hentikan kapan saja.")
                .setContentIntent(openIntent).addAction(Notification.Action.Builder(null,"OFF",stopIntent).build())
                .setOngoing(true).build()
            startForeground(834,note)
            wm = getSystemService(WINDOW_SERVICE) as WindowManager
            radius = dp(9f)
            setupWindows()
            running = true
            gateHandler.post(revalidate)
            sendBroadcast(Intent(STATE_CHANGED).setPackage(packageName))
        } catch (e: Exception) {
            Toast.makeText(this,"Overlay tidak bisa dibuka: periksa izin Android",Toast.LENGTH_LONG).show()
            stopSelf()
        }
        return START_NOT_STICKY
    }
    private fun setupWindows() {
        val common = WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
        gp = WindowManager.LayoutParams(-1,-1,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            common or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.TOP or Gravity.START
            // Stay below Android 12's default 0.8 opacity limit for pass-through windows.
            alpha = .65f
        }
        guide = GuideView().also { wm.addView(it,gp) }
        tp = WindowManager.LayoutParams(-2,-2,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
            common or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT).apply {
            gravity = Gravity.TOP or Gravity.START; x = dp(12f).toInt(); y=dp(44f).toInt()
        }
        val panel=LinearLayout(this).apply {
            orientation=LinearLayout.VERTICAL; setPadding(dp(6f).toInt(),dp(5f).toInt(),dp(6f).toInt(),dp(5f).toInt())
            background=GradientDrawable().apply { setColor(0xee11251b.toInt());cornerRadius=dp(12f);setStroke(dp(1f).toInt(),0xff66cc9a.toInt()) }
        }
        val top=LinearLayout(this)
        val title=TextView(this).apply {
            text="⋮⋮ AIM ON";textSize=13f;setTextColor(0xff9af4bc.toInt());setPadding(dp(8f).toInt(),dp(9f).toInt(),dp(8f).toInt(),dp(9f).toInt())
        }
        var startX=0;var startY=0;var rawX=0f;var rawY=0f
        title.setOnTouchListener { _,event ->
            when(event.actionMasked){
                MotionEvent.ACTION_DOWN->{startX=tp.x;startY=tp.y;rawX=event.rawX;rawY=event.rawY;true}
                MotionEvent.ACTION_MOVE->{tp.x=(startX+event.rawX-rawX).toInt().coerceAtLeast(0);tp.y=(startY+event.rawY-rawY).toInt().coerceAtLeast(0)
                    val v=guide; val t=toolbar
                    if(v!=null&&t!=null){tp.x=tp.x.coerceAtMost((v.width-t.width).coerceAtLeast(0));tp.y=tp.y.coerceAtMost((v.height-t.height).coerceAtLeast(0));wm.updateViewLayout(t,tp)};true}
                MotionEvent.ACTION_UP,MotionEvent.ACTION_CANCEL->true
                else->false
            }
        }
        top.addView(title);top.addView(btn("OFF"){stopSelf()});panel.addView(top)
        readout=TextView(this).apply {textSize=11f;setTextColor(Color.WHITE);setPadding(dp(5f).toInt(),0,0,dp(3f).toInt());maxWidth=dp(220f).toInt()}
        panel.addView(readout)
        val row=LinearLayout(this)
        listOf("C","T","P","A").forEachIndexed{ i,label ->row.addView(btn(label){enterPlacement(i)}) }
        panel.addView(row)
        val row2=LinearLayout(this)
        row2.addView(btn("R−"){radius=(radius-dp(1f)).coerceAtLeast(dp(3f));refresh()})
        row2.addView(btn("R+"){radius=(radius+dp(1f)).coerceAtMost(dp(32f));refresh()})
        row2.addView(btn("KUNCI"){lockGuide()})
        panel.addView(row2)
        val row3=LinearLayout(this)
        row3.addView(btn("RESET"){marks.fill(null);lockGuide()})
        row3.addView(btn("BUKA"){startActivity(Intent(this,MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))})
        panel.addView(row3)
        toolbar=panel;wm.addView(panel,tp);refresh()
    }
    private fun btn(text: String,action: ()->Unit)=Button(this).apply{
        this.text=text;textSize=10f;minWidth=0;minimumWidth=0;minHeight=0;minimumHeight=0
        setPadding(dp(6f).toInt(),dp(2f).toInt(),dp(6f).toInt(),dp(2f).toInt())
        layoutParams=LinearLayout.LayoutParams(-2,dp(34f).toInt())
        setOnClickListener { action() }
    }
    private fun enterPlacement(i:Int){
        placing=i;gp.flags=gp.flags and WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE.inv()
        guide?.let{wm.updateViewLayout(it,gp)};refresh()
    }
    private fun lockGuide(){
        placing=-1;gp.flags=gp.flags or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        guide?.let{wm.updateViewLayout(it,gp)};refresh()
    }
    private data class Result(val ghost:PointF,val ideal:Double,val error:Double?,val cut:Double)
    private fun solve():Result? {
        val c=marks[0]?:return null;val o=marks[1]?:return null;val p=marks[2]?:return null
        val len=hypot((p.x-o.x).toDouble(),(p.y-o.y).toDouble());if(len<1||hypot((c.x-o.x).toDouble(),(c.y-o.y).toDouble())<2*radius)return null
        val ghost=PointF((o.x-2*radius*(p.x-o.x)/len).toFloat(),(o.y-2*radius*(p.y-o.y)/len).toFloat())
        if(hypot((ghost.x-c.x).toDouble(),(ghost.y-c.y).toDouble())<1)return null
        val ideal=atan2((ghost.y-c.y).toDouble(),(ghost.x-c.x).toDouble());val target=atan2((p.y-o.y).toDouble(),(p.x-o.x).toDouble())
        val cut=abs(atan2(sin(ideal-target),cos(ideal-target)));if(cut>=PI/2)return null
        val err=marks[3]?.let{ val a=atan2((it.y-c.y).toDouble(),(it.x-c.x).toDouble());abs(atan2(sin(a-ideal),cos(a-ideal))) }
        return Result(ghost,ideal,err,cut)
    }
    private fun refresh(){
        val a=solve()
        readout.text=when{
            placing>=0 -> "Sentuh/geser: "+names[placing]
            marks.take(3).any{it==null}->"Atur C · T · P, lalu KUNCI"
            a==null -> "Rute langsung tidak valid"
            a.error!=null -> "Selisih %.1f° · cut %.0f°".format(a.error*180/PI,a.cut*180/PI)
            else -> "Cut %.0f° · R %.0f px".format(a.cut*180/PI,radius)
        }
        guide?.invalidate()
    }
    private inner class GuideView:View(this@OverlayService){
        private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
        override fun onDraw(canvas:Canvas){
            super.onDraw(canvas)
            val a=solve()
            fun line(p:PointF,q:PointF,color:Int,dash:Boolean=false){
                paint.color=color;paint.style=Paint.Style.STROKE;paint.strokeWidth=dp(2.4f)
                paint.pathEffect=if(dash)DashPathEffect(floatArrayOf(dp(7f),dp(5f)),0f)else null
                canvas.drawLine(p.x,p.y,q.x,q.y,paint);paint.pathEffect=null
            }
            if(a!=null){
                line(marks[0]!!,a.ghost,0xffa2fbbc.toInt(),true)
                line(marks[1]!!,marks[2]!!,0xffffbf54.toInt(),true)
                paint.color=0xffa2fbbc.toInt();paint.style=Paint.Style.STROKE;paint.strokeWidth=dp(2f)
                canvas.drawCircle(a.ghost.x,a.ghost.y,radius,paint)
                marks[3]?.let{line(marks[0]!!,it,ink[3])}
            }
            marks.forEachIndexed{i,p->if(p!=null){
                paint.color=ink[i];paint.style=Paint.Style.STROKE;paint.strokeWidth=dp(1.5f)
                canvas.drawCircle(p.x,p.y,if(i<2)radius else dp(10f),paint)
                canvas.drawLine(p.x-dp(5f),p.y,p.x+dp(5f),p.y,paint);canvas.drawLine(p.x,p.y-dp(5f),p.x,p.y+dp(5f),paint)
                paint.style=Paint.Style.FILL;paint.textSize=dp(11f);canvas.drawText(arrayOf("C","T","P","A")[i],p.x+radius+dp(4f),p.y-radius,paint)
            }}
        }
        override fun onTouchEvent(event:MotionEvent):Boolean{
            if(placing<0)return false
            when(event.actionMasked){
                MotionEvent.ACTION_DOWN,MotionEvent.ACTION_MOVE->{marks[placing]=PointF(event.x,event.y);refresh();return true}
                MotionEvent.ACTION_UP->{marks[placing]=PointF(event.x,event.y);performClick();lockGuide();return true}
                MotionEvent.ACTION_CANCEL->{lockGuide();return true}
            };return true
        }
        override fun performClick():Boolean{super.performClick();return true}
        override fun onSizeChanged(w:Int,h:Int,oldw:Int,oldh:Int){
            super.onSizeChanged(w,h,oldw,oldh)
            if(oldw>0&&oldh>0&&(w!=oldw||h!=oldh)){marks.fill(null); if(toolbar!=null)post{lockGuide()}}
        }
    }
    override fun onConfigurationChanged(newConfig:Configuration){
        super.onConfigurationChanged(newConfig);marks.fill(null)
        if(::tp.isInitialized){tp.x=dp(12f).toInt();tp.y=dp(44f).toInt();toolbar?.let{wm.updateViewLayout(it,tp)}}
        if(::gp.isInitialized)lockGuide()
    }
    override fun onDestroy(){
        running=false
        gateHandler.removeCallbacks(revalidate)
        sendBroadcast(Intent(STATE_CHANGED).setPackage(packageName))
        if(::wm.isInitialized){toolbar?.let{runCatching{wm.removeView(it)}};guide?.let{runCatching{wm.removeView(it)}}}
        toolbar=null;guide=null;stopForeground(STOP_FOREGROUND_REMOVE);super.onDestroy()
    }
}
