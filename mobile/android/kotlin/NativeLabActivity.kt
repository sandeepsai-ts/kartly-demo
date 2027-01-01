package com.kartly.kartly_mobile

import android.app.Activity
import android.app.AlertDialog
import android.app.DatePickerDialog
import android.os.Bundle
import android.widget.*

class NativeLabActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.native_lab)
        title = "Native Android"
        val result = findViewById<TextView>(R.id.native_result)
        val name = findViewById<EditText>(R.id.native_name)
        val terms = findViewById<CheckBox>(R.id.native_terms)
        val city = findViewById<Spinner>(R.id.native_city)
        city.adapter = ArrayAdapter(this, android.R.layout.simple_spinner_dropdown_item, listOf("Chennai", "Bengaluru", "Hyderabad"))
        findViewById<Button>(R.id.native_submit).setOnClickListener {
            result.text = if (terms.isChecked) "Saved ${name.text}, ${city.selectedItem}" else "Please accept the terms"
        }
        findViewById<Button>(R.id.native_dialog).setOnClickListener {
            AlertDialog.Builder(this).setTitle("Delete item?").setMessage("This is a native dialog.")
                .setPositiveButton("Delete") { _, _ -> result.text = "Deleted" }
                .setNegativeButton("Cancel") { _, _ -> result.text = "Cancelled" }.show()
        }
        findViewById<Button>(R.id.native_date).setOnClickListener {
            DatePickerDialog(this, { _, y, m, d -> result.text = "Date $y-${m + 1}-$d" }, 2027, 0, 1).show()
        }
        findViewById<Button>(R.id.native_toast).setOnClickListener {
            Toast.makeText(this, "Native toast message", Toast.LENGTH_LONG).show()
        }
        findViewById<SeekBar>(R.id.native_seek).setOnSeekBarChangeListener(object : SeekBar.OnSeekBarChangeListener {
            override fun onProgressChanged(bar: SeekBar, value: Int, fromUser: Boolean) { result.text = "Volume $value" }
            override fun onStartTrackingTouch(bar: SeekBar) {}
            override fun onStopTrackingTouch(bar: SeekBar) {}
        })
    }
}
